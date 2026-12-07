import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { z } from "zod";
import { contentPolicy } from "./content-policy";
import type { Member } from "./auth";
import { db, lock, type Tx, writeTransaction } from "./db";
import { body, id, json, limit } from "./http";
import { fail, missing } from "./errors";
import { fileFormat, assertCapacity } from "./storage-rules";
import { inspectStoredAsset } from "./security-scan";
import {
  assetPath,
  ensureStorage,
  storageStats,
  streamAsset,
  serveStored,
  verifyAsset,
} from "./storage";
import { resourceDto, resourceSelect } from "./library";
import {
  resourceMetadata,
  assetSelect,
  jobSelect,
  isImage,
  dayStart,
} from "./resource-fields";
import { publishResource } from "./imports";
import { arrange, preparePublishedResource } from "./ai";
import { notify } from "./community";
import { reserveUsage } from "./usage";
import {
  audienceIdsSchema,
  canAccessScopedItem,
  visibilitySchema,
} from "./visibility";
export async function accessibleResource(
  resourceId: string,
  user: Member,
  draftOnly = false,
  tx: Tx = db,
) {
  const r = await tx.resource.findFirst({
    where: {
      id: resourceId,
      ...(draftOnly
        ? { status: "DRAFT" as const }
        : { status: { not: "HIDDEN" as const } }),
    },
    include: {
      assets: {
        orderBy: [{ order: "asc" }, { id: "asc" }],
        omit: { textCache: true },
      },
    },
  });
  if (!r) missing();
  if (r.status !== "PUBLISHED") {
    if (r.uploadedById !== user.id && user.role !== "ADMIN") missing();
  } else if (!canAccessScopedItem(r, user)) {
    missing();
  }
  if (draftOnly && r.uploadedById !== user.id && user.role !== "ADMIN")
    missing();
  return r;
}
export async function assertResourceAccess(resourceId: string, user: Member) {
  const r = await db.resource.findFirst({
    where: { id: resourceId, status: { not: "HIDDEN" } },
    select: {
      status: true,
      uploadedById: true,
      visibility: true,
      audienceIds: true,
    },
  });
  if (
    !r ||
    (r.status !== "PUBLISHED" &&
      r.uploadedById !== user.id &&
      user.role !== "ADMIN") ||
    !canAccessScopedItem(r, user)
  )
    missing();
}
export async function uploadDetail(resourceId: string, user: Member) {
  const r = await db.resource.findUniqueOrThrow({
    where: { id: resourceId },
    select: {
      ...resourceSelect(user.id),
      suggestion: true,
      jobs: { orderBy: { createdAt: "desc" }, take: 1, select: jobSelect },
    },
  });
  const { jobs, ...dto } = r;
  return {
    ...resourceDto(dto),
    job: jobs[0] ?? null,
    suggestion: r.suggestion,
  };
}
export async function uploads(req: Request, parts: string[], user: Member) {
  if (!contentPolicy().memberUploads && user.role !== "ADMIN")
    fail(403, "资料由管理员统一导入，请通过求资料话题提出需求");
  const [, key, , assetId] = parts;
  const url = new URL(req.url);
  if (parts.length === 1 && req.method === "GET") {
    const page = z.coerce
        .number()
        .int()
        .min(1)
        .max(100000)
        .parse(url.searchParams.get("page") ?? 1),
      pageSize = limit(url);
    const rows = await db.resource.findMany({
      where: { uploadedById: user.id, status: { not: "HIDDEN" } },
      select: {
        ...resourceSelect(user.id),
        jobs: { take: 1, orderBy: { createdAt: "desc" }, select: jobSelect },
      },
      take: pageSize,
      skip: (page - 1) * pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    });
    return json({
      page,
      pageSize,
      total: await db.resource.count({
        where: { uploadedById: user.id, status: { not: "HIDDEN" } },
      }),
      items: rows.map(({ jobs, ...r }) => ({
        ...resourceDto(r),
        job: jobs[0] ?? null,
      })),
    });
  }
  if (parts.length === 1 && req.method === "POST") {
    const data = await body(
      req,
      z
        .object({
          files: z
            .array(
              z
                .object({
                  fileName: z.string().max(255),
                  size: z.number().int().positive(),
                  sha256: z
                    .string()
                    .regex(/^[a-f0-9]{64}$/i)
                    .toLowerCase(),
                })
                .strict(),
            )
            .min(1)
            .max(20),
          groupImages: z.boolean().default(false),
          courseId: id.optional(),
          requestId: id.optional(),
          uploadKey: id.optional(),
          visibility: visibilitySchema.optional(),
          audienceIds: audienceIdsSchema.optional(),
        })
        .strict(),
    );
    const files = data.files.map((f) => ({
      ...f,
      format: fileFormat(f.fileName, f.size),
    }));
    const images = files.filter((f) => isImage(f.format));
    if (images.reduce((sum, f) => sum + f.size, 0) > 100 * 1024 ** 2)
      fail(413, "图片合计不能超过100MiB");
    const groups: (typeof files)[] = [];
    for (const f of files) {
      if (data.groupImages && isImage(f.format)) {
        if (!groups.some((g) => g === images)) groups.push(images);
      } else groups.push([f]);
    }
    const ids = await writeTransaction(async (tx) => {
      await lock(tx, 5);
      await ensureStorage();
      if (data.uploadKey) {
        const old = await tx.resource.findMany({
          where: { uploadedById: user.id, uploadRequestId: data.uploadKey },
          select: { id: true },
        });
        if (old.length) {
          const prior = await tx.asset.findMany({
            where: { resourceId: { in: old.map((r) => r.id) } },
            select: { fileName: true, fileSize: true, sha256: true },
          });
          if (
            prior.length !== files.length ||
            files.some(
              (f) =>
                !prior.some(
                  (p) =>
                    p.fileName === f.fileName &&
                    p.fileSize === f.size &&
                    p.sha256 === f.sha256,
                ),
            )
          )
            fail(409, "上传标识已用于不同的文件");
          return old.map((r) => r.id);
        }
      }
      if (data.requestId) {
        const request = await tx.topic.findFirst({
          where: {
            id: data.requestId,
            hidden: false,
            resolved: false,
            category: "MATERIAL_REQUEST",
          },
        });
        if (!request) fail(400, "求资料请求不存在或已关闭");
        if (data.courseId && data.courseId !== request.courseId)
          fail(400, "上传课程必须与求资料请求一致");
        data.courseId = request.courseId!;
      }
      if (
        data.courseId &&
        !(await tx.course.findUnique({ where: { id: data.courseId } }))
      )
        fail(400, "课程不存在");
      await reserveUsage(tx, user.id, "UPLOAD", groups.length);
      const stats = await storageStats(tx);
      assertCapacity(
        stats.usedBytes,
        stats.reservedBytes,
        files.reduce((n, f) => n + f.size, 0),
        stats.freeBytes,
      );
      const created: string[] = [];
      for (const group of groups) {
        const primary = group[0];
        const r = await tx.resource.create({
          data: {
            title: primary.fileName.replace(/\.[^.]+$/, ""),
            kind: data.courseId ? "COURSE" : "GENERAL",
            courseId: data.courseId,
            uploadedById: user.id,
            fileName: primary.fileName,
            fileSize: primary.size,
            format: primary.format,
            uploadRequestId: data.uploadKey ?? randomUUID(),
            sourceTopicId: data.requestId,
            visibility: data.visibility ?? "MEMBERS",
            audienceIds: data.audienceIds ?? [],
            assets: {
              create: group.map((f, order) => ({
                fileName: f.fileName,
                fileSize: f.size,
                sha256: f.sha256,
                format: f.format,
                order,
                storageKey: randomUUID(),
              })),
            },
          },
        });
        created.push(r.id);
      }
      return created;
    });
    return json({
      items: await Promise.all(ids.map((k) => uploadDetail(k, user))),
    });
  }
  if (parts.length === 4 && parts[2] === "assets" && req.method === "PUT") {
    if (
      req.headers.get("content-type")?.split(";")[0] !==
      "application/octet-stream"
    )
      fail(415, "需要原始文件流");
    const row = await writeTransaction(async (tx) => {
      await lock(tx, 3, key);
      const r = await accessibleResource(key, user, false, tx);
      if (r.uploadedById !== user.id && user.role !== "ADMIN") missing();
      const a = r.assets.find((a) => a.id === assetId);
      if (!a) missing();
      if (a.complete) return a;
      if (r.status !== "DRAFT") fail(409, "仅草稿可以上传");
      if (a.leaseUntil && a.leaseUntil > new Date()) fail(409, "文件正在上传");
      await tx.asset.update({
        where: { id: a.id },
        data: { leaseUntil: new Date(Date.now() + 16 * 60000) },
      });
      return a;
    });
    if (row.complete) return json({ ok: true });
    try {
      await streamAsset(
        req,
        row.storageKey!,
        row.fileSize,
        row.sha256,
        row.format,
      );
      if (isImage(row.format)) {
        try {
          const { default: sharp } = await import("sharp");
          const meta = await sharp(assetPath(row.storageKey!, "blob"), {
            limitInputPixels: 20_000_000,
          }).metadata();
          if (
            !meta.width ||
            !meta.height ||
            meta.width * meta.height > 20_000_000 ||
            !["jpeg", "png", "webp"].includes(meta.format ?? "") ||
            (meta.pages && meta.pages > 1) ||
            (row.format === "jpg" ? "jpeg" : row.format) !== meta.format
          )
            fail(422, "图片类型或像素不符合限制");
        } catch {
          await rm(assetPath(row.storageKey!, "blob"), { force: true });
          fail(422, "图片无效或超过2000万像素");
        }
      } else {
        try {
          await inspectStoredAsset(
            assetPath(row.storageKey!, "blob"),
            row.format,
            row.fileSize,
          );
        } catch (err) {
          await rm(assetPath(row.storageKey!, "blob"), { force: true });
          throw err;
        }
      }
      await writeTransaction(async (tx) => {
        await lock(tx, 3, key);
        const r = await accessibleResource(key, user, true, tx);
        await tx.asset.update({
          where: { id: row.id },
          data: { complete: true, leaseUntil: null },
        });
        if (r.assets[0]?.id === row.id)
          await tx.resource.update({
            where: { id: key },
            data: { assetKey: row.storageKey },
          });
      });
    } finally {
      await db.asset.updateMany({
        where: { id: row.id },
        data: { leaseUntil: null },
      });
    }
    return json({ ok: true });
  }
  if (!key) missing();
  const workspace = await accessibleResource(key, user, req.method !== "GET");
  if (workspace.uploadedById !== user.id && user.role !== "ADMIN") missing();
  if (parts.length === 2) {
    if (req.method === "GET") return json(await uploadDetail(key, user));
    if (req.method === "PATCH") {
      const { assetOrder, ...fields } = await body(
        req,
        resourceMetadata
          .extend({ assetOrder: z.array(id).max(20).optional() })
          .strict(),
      );
      await writeTransaction(async (tx) => {
        await lock(tx, 3, key);
        const r = await accessibleResource(key, user, true, tx);
        if (
          (fields.kind ?? r.kind) === "COURSE" &&
          !(fields.courseId === undefined ? r.courseId : fields.courseId)
        )
          fail(400, "课程资料需要选择课程");
        if (assetOrder) {
          if (
            assetOrder.length !== r.assets.length ||
            new Set(assetOrder).size !== r.assets.length ||
            assetOrder.some((k) => !r.assets.some((a) => a.id === k))
          )
            fail(400, "图片顺序无效");
          for (let i = 0; i < assetOrder.length; i++)
            await tx.asset.update({
              where: { id: assetOrder[i] },
              data: { order: i },
            });
          const first = r.assets.find((a) => a.id === assetOrder[0])!;
          Object.assign(fields, {
            format: first.format,
            fileSize: first.fileSize,
            fileName: first.fileName,
            assetKey: first.complete ? first.storageKey : null,
          });
        }
        await tx.resource.update({ where: { id: key }, data: fields });
      });
      return json(await uploadDetail(key, user));
    }
    if (req.method === "DELETE") {
      return json(await deleteResourceCompletely(key, user, false));
    }
  }
  if (parts.length === 3 && req.method === "POST") {
    if (parts[2] === "publish") {
      await writeTransaction(async (tx) => {
        await lock(tx, 3, key);
        const r = await accessibleResource(key, user, true, tx);
        if (r.kind === "COURSE" && !r.courseId)
          fail(400, "课程资料需要选择课程");
        if (!r.assets.length || r.assets.some((a) => !a.complete))
          fail(409, "请先完成所有文件上传");
        for (const a of r.assets) await verifyAsset(a.storageKey, a.fileSize);
        await publishResource(tx, key, true);
        if (r.sourceTopicId) {
          const topic = await tx.topic.findFirst({
            where: {
              id: r.sourceTopicId,
              hidden: false,
              category: "MATERIAL_REQUEST",
            },
          });
          if (topic) {
            const reply = await tx.comment.create({
              data: {
                topicId: topic.id,
                authorId: user.id,
                content: "已上传资料：" + r.title,
                attachedResourceId: r.id,
              },
            });
            await notify(
              tx,
              user,
              "",
              "/topics/" + topic.id + "#comment-" + reply.id,
              "为你的求资料请求上传了资料",
              [topic.authorId],
            );
          }
        }
      });
      void preparePublishedResource(key).catch(() => {});
      return json(await uploadDetail(key, user));
    }
    if (parts[2] === "arrange")
      return json(
        await arrange(key, user, url.searchParams.get("retry") === "1"),
      );
  }
  return missing();
}
export async function deleteResourceCompletely(
  key: string,
  user: Member,
  allowPublished = false,
) {
  const keys = await writeTransaction(async (tx) => {
    await lock(tx, 3, key);
    const r = await tx.resource.findFirst({
      where: {
        id: key,
        ...(allowPublished
          ? { status: { not: "HIDDEN" as const } }
          : { status: "DRAFT" as const }),
      },
      include: {
        assets: {
          orderBy: [{ order: "asc" }, { id: "asc" }],
          omit: { textCache: true },
        },
      },
    });
    if (!r || (r.uploadedById !== user.id && user.role !== "ADMIN")) missing();
    if (r.assets.some((a) => a.leaseUntil && a.leaseUntil > new Date()))
      fail(409, "请等待上传结束");
    await tx.comment.updateMany({
      where: { attachedResourceId: key },
      data: { attachedResourceId: null },
    });
    await tx.comment.deleteMany({ where: { resourceId: key } });
    await tx.resource.delete({ where: { id: key } });
    return r.assets
      .map((a) => a.storageKey)
      .filter((k): k is string => Boolean(k));
  });
  for (const k of keys) {
    await rm(assetPath(k, "blob"), { force: true });
    await rm(assetPath(k, "part"), { force: true });
  }
  return { ok: true };
}
export async function serveAsset(req: Request, key: string, user: Member) {
  const a = await db.asset.findUnique({
    where: { id: key },
    omit: { textCache: true },
  });
  if (!a || !a.complete) missing();
  await assertResourceAccess(a.resourceId, user);
  return serveStored(req, a.storageKey, a.fileSize, a.fileName, a.format);
}
