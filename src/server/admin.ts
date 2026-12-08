import { z } from "zod";
import { db, lock, writeTransaction } from "./db";
import { userFields, type Member } from "./auth";
import {
  body,
  dateField,
  json,
  limit,
  optionalText,
  tags,
  textField,
} from "./http";
import { fail, missing } from "./errors";
import { digest, token } from "./security";
import { resourceDto, resourceSelect } from "./library";
import { courseDto, courseInput, courseSelect, createCourse } from "./courses";
import { publishResource, slug } from "./imports";
import { resourceMetadata } from "./resource-fields";
import { aiOverview } from "./ai-overview";
import { getAiRouteStatus, setAiRouteMode } from "./ai-route";
import { storageStats } from "./storage";

async function reportsWithLinks(take: number, skip: number) {
  const reports = await db.report.findMany({
    take,
    skip,
    orderBy: [{ resolved: "asc" }, { createdAt: "desc" }, { id: "desc" }],
    select: {
      id: true,
      reason: true,
      targetType: true,
      targetId: true,
      resolved: true,
      createdAt: true,
    },
  });
  const ids = reports
    .filter((r) => r.targetType === "COMMENT")
    .map((r) => r.targetId);
  const comments = ids.length
    ? await db.comment.findMany({
        where: { id: { in: ids } },
        select: { id: true, topicId: true, resourceId: true },
      })
    : [];
  const commentLinks = new Map(
    comments.map((c) => {
      const page = c.topicId
        ? "/topics/" + c.topicId
        : "/resources/" + c.resourceId;
      return [c.id, page + "#comment-" + c.id];
    }),
  );
  return reports.map((report) => {
    if (report.targetType === "COMMENT")
      return { ...report, href: commentLinks.get(report.targetId) ?? null };
    const path = report.targetType === "TOPIC" ? "/topics/" : "/resources/";
    return { ...report, href: path + report.targetId };
  });
}

export async function admin(
  req: Request,
  route: string,
  key: string,
  user: Member,
) {
  if (user.role !== "ADMIN") fail(403, "需要管理员权限");
  switch (route) {
    case "PUT /admin/ai-route": {
      const data = await body(
        req,
        z.object({ mode: z.enum(["PROXY_FIRST", "DIRECT_API"]) }).strict(),
      );
      await setAiRouteMode(data.mode);
      return json(await getAiRouteStatus());
    }
    case "GET /admin/overview": {
      const [users, resources, unresolvedReports, disk] = await Promise.all([
        db.user.count(),
        db.resource.count(),
        db.report.count({ where: { resolved: false } }),
        storageStats(db),
      ]);
      const { usedBytes, quotaBytes, freeBytes } = disk;
      return json({
        counts: { users, resources, unresolvedReports },
        storage: { usedBytes, quotaBytes, freeBytes },
      });
    }
    case "GET /admin/list": {
      const url = new URL(req.url);
      const tab = z
        .enum([
          "resources",
          "members",
          "imports",
          "ai",
          "courses",
          "quotes",
          "reports",
        ])
        .parse(url.searchParams.get("tab"));
      const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(100000)
        .parse(url.searchParams.get("page") ?? 1);
      const take = limit(url);
      const skip = (page - 1) * take;
      const orderBy = [{ createdAt: "desc" }, { id: "desc" }] as const;
      const pagination = (total: number, current = page) => ({
        page: current,
        pageSize: take,
        total,
        pages: Math.max(1, Math.ceil(total / take)),
      });
      switch (tab) {
        case "resources": {
          const [rows, total] = await Promise.all([
            db.resource.findMany({
              select: resourceSelect(user.id),
              take,
              skip,
              orderBy: [...orderBy],
            }),
            db.resource.count(),
          ]);
          return json({
            tab,
            resources: rows.map(resourceDto),
            pagination: pagination(total),
          });
        }
        case "members": {
          const invitesPage = z.coerce
            .number()
            .int()
            .min(1)
            .max(100000)
            .parse(url.searchParams.get("invitesPage") ?? 1);
          const [users, invites, total, inviteTotal] = await Promise.all([
            db.user.findMany({
              select: userFields,
              take,
              skip,
              orderBy: [...orderBy],
            }),
            db.invite.findMany({
              select: { id: true, uses: true, maxUses: true, expiresAt: true },
              take,
              skip: (invitesPage - 1) * take,
              orderBy: [...orderBy],
            }),
            db.user.count(),
            db.invite.count(),
          ]);
          return json({
            tab,
            users,
            invites,
            pagination: pagination(total),
            invitesPagination: pagination(inviteTotal, invitesPage),
          });
        }
        case "imports": {
          const [tokens, total] = await Promise.all([
            db.importToken.findMany({
              select: { id: true, label: true, createdAt: true, revoked: true },
              take,
              skip,
              orderBy: [...orderBy],
            }),
            db.importToken.count(),
          ]);
          return json({ tab, tokens, pagination: pagination(total) });
        }
        case "courses": {
          const [courses, total] = await Promise.all([
            db.course.findMany({
              select: courseSelect(user.id),
              take,
              skip,
              orderBy: [{ name: "asc" }, { id: "asc" }],
            }),
            db.course.count(),
          ]);
          return json({
            tab,
            courses: courses.map(courseDto),
            pagination: pagination(total),
          });
        }
        case "quotes": {
          const [quotes, total] = await Promise.all([
            db.quote.findMany({
              take,
              skip,
              orderBy: [{ date: "desc" }, { id: "desc" }],
            }),
            db.quote.count(),
          ]);
          return json({ tab, quotes, pagination: pagination(total) });
        }
        case "reports": {
          const [reports, total] = await Promise.all([
            reportsWithLinks(take, skip),
            db.report.count(),
          ]);
          return json({ tab, reports, pagination: pagination(total) });
        }
        case "ai": {
          const [ai, total] = await Promise.all([
            aiOverview(take, skip),
            db.job.count(),
          ]);
          return json({ tab, ai, pagination: pagination(total) });
        }
      }
    }
    case "POST /admin/invites": {
      const data = await body(
        req,
        z
          .object({
            maxUses: z.number().int().min(1).max(1000),
            expiresInDays: z.number().int().min(1).max(365),
          })
          .strict(),
      );
      const code = token();
      await db.invite.create({
        data: {
          codeHash: digest(code),
          maxUses: data.maxUses,
          expiresAt: new Date(Date.now() + data.expiresInDays * 86400000),
        },
      });
      return json({ code });
    }
    case "POST /admin/tokens": {
      const { label } = await body(
        req,
        z.object({ label: textField(100) }).strict(),
      );
      const raw = token();
      const row = await writeTransaction(async (tx) => {
        await lock(tx, 1, user.id);
        const owner = await tx.user.findFirst({
          where: { id: user.id, disabled: false, role: "ADMIN" },
          select: { id: true },
        });
        if (!owner) fail(403, "账号已停用");
        return tx.importToken.create({
          data: { ownerId: user.id, label, hash: digest(raw) },
          select: { id: true },
        });
      });
      return json({ id: row.id, token: raw });
    }
    case "DELETE /admin/tokens/:id":
      await db.importToken.update({
        where: { id: key },
        data: { revoked: true },
      });
      return json({ ok: true });
    case "POST /admin/courses": {
      const data = await body(req, courseInput.extend({ slug }));
      return json(await createCourse(user.id, data));
    }
    case "POST /admin/quotes": {
      const data = await body(
        req,
        z
          .object({
            date: dateField,
            text: textField(2000),
            author: textField(200),
            source: optionalText(500).default(""),
          })
          .strict(),
      );
      return json(
        await db.quote.upsert({
          where: { date: data.date },
          create: data,
          update: data,
        }),
      );
    }
    case "PATCH /admin/users/:id": {
      const { disabled } = await body(
        req,
        z.object({ disabled: z.boolean() }).strict(),
      );
      if (disabled && key === user.id) fail(400, "无法停用当前账号");
      await writeTransaction(async (tx) => {
        await lock(tx, 6);
        await lock(tx, 1, key);
        const actor = await tx.user.findFirst({
          where: { id: user.id, disabled: false, role: "ADMIN" },
          select: { id: true },
        });
        if (!actor) fail(403, "账号已停用");
        const target = await tx.user.findUnique({
          where: { id: key },
          select: { role: true },
        });
        if (!target) missing();
        if (
          disabled &&
          target.role === "ADMIN" &&
          !(await tx.user.count({
            where: { id: { not: key }, role: "ADMIN", disabled: false },
          }))
        )
          fail(400, "至少需要一名启用的管理员");
        await tx.user.update({ where: { id: key }, data: { disabled } });
        if (disabled) {
          await tx.session.deleteMany({ where: { userId: key } });
          await tx.importToken.updateMany({
            where: { ownerId: key },
            data: { revoked: true },
          });
        }
      });
      return json({ ok: true });
    }
    case "PATCH /admin/resources/:id": {
      const { status, ...fields } = await body(
        req,
        resourceMetadata
          .extend({
            status: z.enum(["PUBLISHED", "HIDDEN"]).optional(),
            title: textField(240).optional(),
            description: optionalText(10000).optional(),
            author: optionalText(240).optional(),
            source: optionalText(2000).optional(),
            tags: tags.optional(),
          })
          .strict(),
      );
      return json(
        resourceDto(
          await writeTransaction(async (tx) => {
            await lock(tx, 3, key);
            const current = await tx.resource.findUnique({
              where: { id: key },
              select: { kind: true, courseId: true },
            });
            if (!current) missing();
            if (
              (fields.kind ?? current.kind) === "COURSE" &&
              !(fields.courseId === undefined
                ? current.courseId
                : fields.courseId)
            )
              fail(400, "课程资料需要选择课程");
            if (status === "PUBLISHED") await publishResource(tx, key, false);
            return tx.resource.update({
              where: { id: key },
              data: { ...fields, ...(status === "HIDDEN" && { status }) },
              select: resourceSelect(user.id),
            });
          }),
        ),
      );
    }
    case "PATCH /admin/topics/:id": {
      const data = await body(
        req,
        z.object({ hidden: z.literal(true) }).strict(),
      );
      await db.topic.update({ where: { id: key }, data });
      return json({ ok: true });
    }
    case "PATCH /admin/reports/:id": {
      const data = await body(
        req,
        z.object({ resolved: z.literal(true) }).strict(),
      );
      await db.report.update({ where: { id: key }, data });
      return json({ ok: true });
    }
    case "GET /admin/assets/missing-text": {
      const assets = await db.asset.findMany({
        where: {
          complete: true,
          format: { in: ["pdf", "ppt", "pptx", "docx", "txt", "epub", "xlsx"] },
          resource: { status: "PUBLISHED" },
        },
        orderBy: { createdAt: "desc" },
        take: limit(new URL(req.url)),
        select: {
          id: true,
          resourceId: true,
          format: true,
          fileSize: true,
          sha256: true,
          textCache: true,
          resource: { select: { title: true, courseId: true } },
        },
      });
      const items = assets
        .filter((a) => {
          const tc = a.textCache as { chunks?: unknown[] } | null;
          return !tc || !Array.isArray(tc.chunks) || tc.chunks.length === 0;
        })
        .map(({ textCache: _tc, ...rest }) => rest);
      return json({ items });
    }
    case "POST /admin/announcements": {
      const data = await body(
        req,
        z
          .object({
            text: textField(500),
            href: z
              .string()
              .trim()
              .regex(
                /^\/(resources|topics|admin|checkins|me|users|guide|qa|notebook|courses|materials)(\/[^\s]*)?$|^\/$/,
                "公告跳转路径无效",
              )
              .default("/guide"),
          })
          .strict(),
      );
      const recipients = await db.user.findMany({
        where: { disabled: false },
        select: { id: true },
      });
      if (recipients.length) {
        await db.notification.createMany({
          data: recipients.map((r) => ({
            userId: r.id,
            text: data.text,
            href: data.href,
          })),
        });
      }
      return json({ ok: true, sentCount: recipients.length });
    }
    default:
      return missing();
  }
}
