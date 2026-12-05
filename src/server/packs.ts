import { z } from "zod";
import type { Prisma } from "@prisma/client";
import type { Member } from "./auth";
import { db, lock, writeTransaction } from "./db";
import { body, id, json, optionalText, textField, limit } from "./http";
import { fail, missing } from "./errors";
import { stringArray } from "../lib/normalization";
import { canAccessScopedItem } from "./visibility";
import { packageResourcesAsZip } from "./downloads";
const packSelect = {
  id: true,
  title: true,
  description: true,
  term: true,
  updatedAt: true,
  missing: true,
  author: { select: { id: true, nickname: true } },
  items: {
    orderBy: { order: "asc" },
    select: {
      resourceId: true,
      note: true,
      resource: {
        select: {
          id: true,
          title: true,
          status: true,
          uploadedById: true,
          visibility: true,
          audienceIds: true,
        },
      },
    },
  },
} as const;
const input = z
  .object({
    title: textField(240),
    description: optionalText(4000).optional(),
    term: optionalText(100).optional(),
    items: z
      .array(
        z
          .object({ resourceId: id, note: optionalText(2000).optional() })
          .strict(),
      )
      .max(100),
    missing: z.array(textField(500)).max(30).optional(),
  })
  .strict();
function dto(
  p: Prisma.PackGetPayload<{ select: typeof packSelect }>,
  user?: Pick<Member, "id" | "role">,
) {
  return {
    ...p,
    missing: stringArray(p.missing),
    items: p.items.filter(
      (i) =>
        i.resource.status === "PUBLISHED" &&
        (!user || canAccessScopedItem(i.resource, user)),
    ),
  };
}
export async function packs(
  req: Request,
  courseId: string | undefined,
  key: string | undefined,
  user: Member,
) {
  if (courseId && req.method === "GET") {
    const url = new URL(req.url),
      page = z.coerce
        .number()
        .int()
        .min(1)
        .max(100000)
        .parse(url.searchParams.get("page") ?? 1),
      pageSize = limit(url);
    return json({
      page,
      pageSize,
      total: await db.pack.count({ where: { courseId } }),
      items: (
        await db.pack.findMany({
          where: { courseId },
          select: packSelect,
          orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
          take: pageSize,
          skip: (page - 1) * pageSize,
        })
      ).map((p) => dto(p, user)),
    });
  }
  if (courseId && req.method === "POST") {
    const data = await body(req, input);
    const { items, ...fields } = data;
    return json(
      dto(
        await writeTransaction(async (tx) => {
          if (!(await tx.course.findUnique({ where: { id: courseId } })))
            missing();
          const unique = new Set(items.map((i) => i.resourceId));
          if (unique.size !== items.length) fail(400, "资料不能重复");
          if (
            (await tx.resource.count({
              where: { id: { in: [...unique] }, status: "PUBLISHED" },
            })) !== unique.size
          )
            fail(400, "资料包只能包含已发布资料");
          return tx.pack.create({
            data: {
              ...fields,
              authorId: user.id,
              courseId,
              items: { create: items.map((i, order) => ({ ...i, order })) },
            },
            select: packSelect,
          });
        }),
      ),
    );
  }
  if (key && req.method === "PATCH") {
    const { items, ...fields } = await body(req, input.partial());
    return json(
      dto(
        await writeTransaction(async (tx) => {
          await lock(tx, 12, key);
          const old = await tx.pack.findUnique({ where: { id: key } });
          if (!old) missing();
          if (old.authorId !== user.id && user.role !== "ADMIN")
            fail(403, "仅作者或管理员可修改资料包");
          if (items) {
            const unique = new Set(items.map((i) => i.resourceId));
            if (unique.size !== items.length) fail(400, "资料不能重复");
            if (
              (await tx.resource.count({
                where: { id: { in: [...unique] }, status: "PUBLISHED" },
              })) !== unique.size
            )
              fail(400, "资料包只能包含已发布资料");
            await tx.packItem.deleteMany({ where: { packId: key } });
          }
          return tx.pack.update({
            where: { id: key },
            data: {
              ...fields,
              ...(items
                ? {
                    items: {
                      create: items.map((i, order) => ({ ...i, order })),
                    },
                  }
                : {}),
            },
            select: packSelect,
          });
        }),
      ),
    );
  }
  missing();
}

export async function downloadPack(
  req: Request,
  packId: string,
  user: Member,
) {
  const pack = await db.pack.findUnique({
    where: { id: packId },
    select: {
      id: true,
      title: true,
      items: {
        orderBy: { order: "asc" },
        select: { resourceId: true },
      },
    },
  });
  if (!pack) missing();
  const resourceIds = pack.items.map((item) => item.resourceId);
  if (!resourceIds.length) fail(404, "该资料包暂无可下载资料");
  return packageResourcesAsZip(req, resourceIds, user, pack.title);
}
