import { z } from "zod";
import {
  Prisma,
  ResourceKind,
  MaterialType,
  AnswerStatus,
} from "@prisma/client";
import { db, lock, writeTransaction } from "./db";
import { body, id, json, limit, textField } from "./http";
import { fail, missing } from "./errors";
import type { Member } from "./auth";
import { assetSelect, resourceMetadata } from "./resource-fields";
import {
  COURSE_ICON_KEYS,
  courseDto,
  courseInput,
  courseSelect,
  createCourse,
} from "./courses";
import { stringArray } from "../lib/normalization";
import {
  canAccessScopedItem,
  canManageScopedItem,
  visibilityToDto,
} from "./visibility";
import { deleteResourceCompletely } from "./uploads";
import {
  recommendedCoursesForUser,
  recommendedResourcesForUser,
} from "./recommendations";

const person = { id: true, nickname: true } as const;
export const courseBrief = { select: { id: true, name: true } } as const;
export function resourceSelect(userId: string) {
  return {
    id: true,
    title: true,
    kind: true,
    author: true,
    description: true,
    source: true,
    tags: true,
    courseId: true,
    course: courseBrief,
    format: true,
    fileSize: true,
    fileName: true,
    materialType: true,
    term: true,
    teacher: true,
    examYear: true,
    examType: true,
    answerStatus: true,
    scope: true,
    usageAdvice: true,
    assets: {
      orderBy: [
        { order: "asc" },
        { id: "asc" },
      ] as Prisma.AssetOrderByWithRelationInput[],
      select: assetSelect,
    },
    status: true,
    uploadedById: true,
    visibility: true,
    audienceIds: true,
    createdAt: true,
    publishedAt: true,
    uploadedBy: { select: person },
    bookmarks: { where: { userId }, select: { userId: true }, take: 1 },
  } as const;
}
type ResourceView = Prisma.ResourceGetPayload<{
  select: ReturnType<typeof resourceSelect>;
}>;
export function resourceDto({ bookmarks, ...resource }: ResourceView) {
  return {
    ...resource,
    ...visibilityToDto(resource),
    tags: stringArray(resource.tags),
    totalSize:
      resource.assets.reduce((n, a) => n + a.fileSize, 0) || resource.fileSize,
    bookmarked: bookmarks.length > 0,
  };
}
export async function excludedResourceIdsForUser(user: Member): Promise<string[]> {
  if (user.role === "ADMIN") return [];
  const scoped = await db.resource.findMany({
    where: {
      status: "PUBLISHED",
      visibility: { not: "MEMBERS" },
      uploadedById: { not: user.id },
    },
    select: {
      id: true,
      uploadedById: true,
      visibility: true,
      audienceIds: true,
    },
  });
  return scoped
    .filter((item) => !canAccessScopedItem(item, user))
    .map((item) => item.id);
}
export async function library(
  req: Request,
  route: string,
  key: string,
  user: Member,
) {
  const url = new URL(req.url);
  switch (route) {
    case "PATCH /courses/:id": {
      if (user.role !== "ADMIN") fail(403, "需要管理员权限");
      const data = await body(
        req,
        z
          .object({
            aliases: z.array(textField(160)).max(30).optional(),
            iconKey: z.enum(COURSE_ICON_KEYS).optional(),
            parentId: id.nullable().optional(),
          })
          .strict(),
      );
      if (data.parentId !== undefined) {
        if (data.parentId === key) fail(400, "不能将自己设为父科目");
        if (data.parentId) {
          const parent = await db.course.findUnique({
            where: { id: data.parentId },
            select: { id: true, parentId: true },
          });
          if (!parent) fail(400, "所属一级学科不存在");
          if (parent.parentId) fail(400, "仅支持两级父子科目树");
          const childCount = await db.course.count({
            where: { parentId: key },
          });
          if (childCount > 0)
            fail(400, "已有子科目的学科不能再降为二级科目");
        }
      }
      return json(
        courseDto(
          await db.course.update({
            where: { id: key },
            data,
            select: courseSelect(user.id),
          }),
        ),
      );
    }
    case "POST /courses":
      return json(await createCourse(user.id, await body(req, courseInput)));
    case "GET /courses/:id": {
      const c = await db.course.findUnique({
        where: { id: key },
        select: courseSelect(user.id),
      });
      if (!c) missing();
      return json(courseDto(c));
    }
    case "GET /courses/recommended": {
      const count = z.coerce
        .number()
        .int()
        .min(1)
        .max(20)
        .parse(url.searchParams.get("limit") ?? 8);
      return json(await recommendedCoursesForUser(user, count));
    }
    case "GET /courses": {
      const all = url.searchParams.get("all") === "1";
      const page = all
        ? 1
        : z.coerce
            .number()
            .int()
            .min(1)
            .max(100000)
            .parse(url.searchParams.get("page") ?? 1);
      const pageSize = all ? 200 : limit(url);
      const items = await db.course.findMany({
        orderBy: [{ name: "asc" }, { id: "asc" }],
        take: pageSize,
        skip: (page - 1) * pageSize,
        select: courseSelect(user.id),
      });
      return json({
        items: items.map(courseDto),
        page,
        pageSize,
        total: await db.course.count(),
      });
    }
    case "POST /courses/:id/follow": {
      const followed = await writeTransaction(async (tx) => {
        await lock(tx, 2, user.id + key);
        if (
          !(await tx.course.findUnique({
            where: { id: key },
            select: { id: true },
          }))
        )
          missing();
        const where = { userId: user.id, courseId: key };
        if ((await tx.follow.deleteMany({ where })).count) return false;
        await tx.follow.create({ data: where });
        return true;
      });
      return json({ followed });
    }
    case "GET /resources": {
      const p = url.searchParams;
      const q = z
        .string()
        .trim()
        .max(160)
        .parse(p.get("q") ?? "");
      const kind = z
        .enum(ResourceKind)
        .optional()
        .parse(p.get("kind") || undefined);
      const courseId = id.optional().parse(p.get("courseId") || undefined);
      const contains = { contains: q };
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(100000)
        .parse(p.get("page") ?? 1);
      const pageSize = z.coerce
        .number()
        .int()
        .min(1)
        .max(100)
        .transform((value) => Math.min(value, 50))
        .parse(p.get("pageSize") ?? p.get("limit") ?? 20);
      let courseFilter: string | { in: string[] } | undefined = courseId;
      if (courseId) {
        const children = await db.course.findMany({
          where: { parentId: courseId },
          select: { id: true },
        });
        if (children.length) {
          courseFilter = { in: [courseId, ...children.map((c) => c.id)] };
        }
      }
      const where: Prisma.ResourceWhereInput = {
        status: "PUBLISHED",
        kind,
        courseId: courseFilter,
        materialType: z
          .enum(MaterialType)
          .optional()
          .parse(p.get("materialType") || undefined),
        term: p.get("term") ? { contains: p.get("term")! } : undefined,
        teacher: p.get("teacher") ? { contains: p.get("teacher")! } : undefined,
        examYear: p.get("examYear")
          ? z.coerce.number().int().min(1900).max(2200).parse(p.get("examYear"))
          : undefined,
        answerStatus: z
          .enum(AnswerStatus)
          .optional()
          .parse(p.get("answerStatus") || undefined),
      };
      if (p.get("bookmarked") === "1")
        where.bookmarks = { some: { userId: user.id } };
      if (p.get("following") === "1")
        where.course = { follows: { some: { userId: user.id } } };
      const excludedIds = await excludedResourceIdsForUser(user);
      if (excludedIds.length) where.id = { notIn: excludedIds };
      if (q) {
        const aliasCourses = await db.$queryRaw<
          { id: string }[]
        >`SELECT "id" FROM "Course" WHERE EXISTS (SELECT 1 FROM json_each("aliases") AS alias WHERE instr(lower(CAST(alias.value AS TEXT)),lower(${q})) > 0)`;
        const textMatches =
          q.length >= 2
            ? await db.$queryRaw<{ resourceId: string }[]>`
                SELECT DISTINCT "resourceId"
                FROM "Asset"
                WHERE "complete" = 1
                  AND "textCache" IS NOT NULL
                  AND instr(lower(CAST("textCache" AS TEXT)), lower(${q})) > 0
                LIMIT 120
              `
            : [];
        where.OR = [
          { title: contains },
          { author: contains },
          { description: contains },
          {
            id: {
              in: (
                await db.$queryRaw<
                  { id: string }[]
                >`SELECT "id" FROM "Resource" WHERE EXISTS(SELECT 1 FROM json_each("tags") AS tag WHERE tag.value=${q})`
              ).map((row) => row.id),
            },
          },
          ...(textMatches.length
            ? [{ id: { in: textMatches.map((row) => row.resourceId) } }]
            : []),
          { courseId: { in: aliasCourses.map((c) => c.id) } },
          { fileName: contains },
          { assets: { some: { fileName: contains } } },
          {
            course: {
              is: { OR: [{ name: contains }] },
            },
          },
        ];
      }
      const items = await db.resource.findMany({
        where,
        select: resourceSelect(user.id),
        orderBy: [{ publishedAt: "desc" }, { id: "desc" }],
        take: pageSize,
        skip: (page - 1) * pageSize,
      });
      return json({
        items: items.map(resourceDto),
        total: await db.resource.count({ where }),
        page,
        pageSize,
      });
    }
    case "GET /resources/recommended": {
      const count = z.coerce
        .number()
        .int()
        .min(1)
        .max(20)
        .parse(url.searchParams.get("limit") ?? 6);
      return json(await recommendedResourcesForUser(user, count));
    }
    case "GET /resources/:id": {
      const resource = await db.resource.findFirst({
        where: { id: key, status: "PUBLISHED" },
        select: resourceSelect(user.id),
      });
      if (!resource || !canAccessScopedItem(resource, user)) missing();
      return json(resourceDto(resource));
    }
    case "PATCH /resources/:id": {
      const fields = await body(req, resourceMetadata.strict());
      const existing = await db.resource.findFirst({
        where: { id: key, status: "PUBLISHED" },
        select: { uploadedById: true, kind: true, courseId: true },
      });
      if (!existing) missing();
      if (!canManageScopedItem({ uploadedById: existing.uploadedById }, user))
        fail(403, "仅上传者或管理员可修改资料");
      if (
        (fields.kind ?? existing.kind) === "COURSE" &&
        !(fields.courseId === undefined ? existing.courseId : fields.courseId)
      )
        fail(400, "课程资料需要选择课程");
      if (
        fields.courseId &&
        !(await db.course.findUnique({
          where: { id: fields.courseId },
          select: { id: true },
        }))
      )
        fail(400, "课程不存在");
      const updated = await db.resource.update({
        where: { id: key },
        data: fields,
        select: resourceSelect(user.id),
      });
      return json(resourceDto(updated));
    }
    case "DELETE /resources/:id": {
      return json(await deleteResourceCompletely(key, user, true));
    }
    case "POST /resources/:id/bookmark": {
      const bookmarked = await writeTransaction(async (tx) => {
        await lock(tx, 2, user.id + key);
        const r = await tx.resource.findFirst({
          where: { id: key, status: "PUBLISHED" },
          select: {
            id: true,
            uploadedById: true,
            visibility: true,
            audienceIds: true,
          },
        });
        if (!r || !canAccessScopedItem(r, user)) missing();
        const where = { userId: user.id, resourceId: key };
        if ((await tx.bookmark.deleteMany({ where })).count) return false;
        await tx.bookmark.create({ data: where });
        return true;
      });
      return json({ bookmarked });
    }
    case "GET /resources/:id/progress":
    case "PUT /resources/:id/progress": {
      const resource = await db.resource.findFirst({
        where: { id: key, status: "PUBLISHED" },
        select: {
          format: true,
          uploadedById: true,
          visibility: true,
          audienceIds: true,
        },
      });
      if (!resource || !canAccessScopedItem(resource, user)) missing();
      const where = { userId: user.id, resourceId: key };
      if (req.method === "GET") {
        const progress = await db.progress.findUnique({
          where: { userId_resourceId: where },
          select: { format: true, position: true, percentage: true },
        });
        return json({ progress });
      }
      const data = await body(
        req,
        z.object({
          format: z.enum([
            "pdf",
            "epub",
            "txt",
            "docx",
            "ppt",
            "pptx",
            "xlsx",
            "mp3",
            "jpg",
            "png",
            "webp",
          ]),
          position: textField(4096),
          percentage: z.number().min(0).max(100),
        }),
      );
      if (data.format !== resource.format) fail(400, "阅读进度与文件格式不符");
      await db.progress.upsert({
        where: { userId_resourceId: where },
        update: data,
        create: { ...where, ...data },
      });
      return json({ ok: true });
    }
    default:
      return missing();
  }
}
