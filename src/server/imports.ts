import { randomUUID } from "node:crypto";
import { z } from "zod";
import { type ImportRecord, ResourceKind } from "@prisma/client";
import { importer } from "./auth";
import { db, lock, type Tx, writeTransaction } from "./db";
import { body, json, optionalText, tags, textField } from "./http";
import { fail, missing } from "./errors";
import { digest } from "./security";
import { resourceMetadata } from "./resource-fields";
import { preparedTextSchema } from "../lib/prepared-text";
import { savePreparedText } from "./prepared-text";
import { assertCapacity, fileFormat } from "./storage-rules";
import {
  ensureStorage,
  leaseMs,
  storageStats,
  streamAsset,
  verifyAsset,
} from "./storage";

export const slug = z
  .string()
  .trim()
  .max(100)
  .regex(/^[a-z0-9]+(?:[-_][a-z0-9]+)*$/);
const metadata = resourceMetadata
  .extend({
    key: textField(256),
    title: textField(240),
    kind: z.enum(ResourceKind),
    author: optionalText(240).default(""),
    description: optionalText(10000).default(""),
    source: optionalText(2000).default(""),
    tags: tags.default([]),
    courseSlug: slug.optional(),
    fileName: textField(255),
    size: z.number().int().positive(),
    sha256: z
      .string()
      .regex(/^[a-f0-9]{64}$/i)
      .toLowerCase(),
  })
  .strict()
  .refine((data) => data.kind !== "COURSE" || Boolean(data.courseSlug), {
    path: ["courseSlug"],
    message: "课程资料需要课程标识",
  });
function dto(row: ImportRecord) {
  return { id: row.id, status: row.status, resourceId: row.resourceId };
}
async function lookup(tx: Tx, id: string, ownerId: string) {
  const row = await tx.importRecord.findFirst({
    where: { id, ownerId },
    include: { resource: { select: { format: true, fileName: true } } },
  });
  if (!row) missing();
  return row;
}
export async function publishResource(
  tx: Tx,
  resourceId: string,
  viaImport: boolean,
) {
  await lock(tx, 3, resourceId);
  const r = await tx.resource.findUnique({
    where: { id: resourceId },
    select: {
      assetKey: true,
      status: true,
      fileSize: true,
      publishedAt: true,
      courseId: true,
      kind: true,
      assets: { select: { complete: true, storageKey: true, fileSize: true } },
      uploadedById: true,
      importRecord: { select: { status: true } },
    },
  });
  if (!r) missing();
  if (!r.assetKey || r.importRecord?.status === "PENDING")
    fail(409, "请先完成文件上传");
  if (viaImport && r.status === "HIDDEN") fail(409, "资源已被隐藏");
  if (r.kind === "COURSE" && !r.courseId) fail(400, "课程资料需要选择课程");
  if (r.assets.some((a) => !a.complete)) fail(409, "请先完成所有文件上传");
  await verifyAsset(r.assetKey, r.fileSize);
  for (const a of r.assets) await verifyAsset(a.storageKey, a.fileSize);
  if (r.status !== "PUBLISHED") {
    await tx.resource.update({
      where: { id: resourceId },
      data: { status: "PUBLISHED", publishedAt: r.publishedAt ?? new Date() },
    });
    await tx.importRecord.updateMany({
      where: { resourceId },
      data: { status: "PUBLISHED" },
    });
    if (!r.publishedAt && r.courseId) {
      const recipients = await tx.follow.findMany({
        where: {
          courseId: r.courseId,
          userId: { not: r.uploadedById },
          user: { disabled: false },
        },
        select: { userId: true },
      });
      if (recipients.length)
        await tx.notification.createMany({
          data: recipients.map((u) => ({
            ...u,
            text: "你关注的课程有了新资料",
            href: "/resources/" + resourceId,
          })),
        });
    }
  }
}
export async function imports(req: Request, route: string, key: string) {
  const ownerId = await importer(req);
  switch (route) {
    case "POST /imports": {
      const data = await body(req, metadata);
      const format = fileFormat(data.fileName, data.size);
      const metadataHash = digest(JSON.stringify(data));
      const record = await writeTransaction(async (tx) => {
        await lock(tx, 4, ownerId + ":" + data.key);
        const existing = await tx.importRecord.findUnique({
          where: { ownerId_key: { ownerId, key: data.key } },
        });
        if (existing) {
          if (existing.metadataHash !== metadataHash)
            fail(409, "该导入标识已用于不同元数据");
          return existing;
        }
        await lock(tx, 5);
        const storage = await storageStats(tx);
        assertCapacity(
          storage.usedBytes,
          storage.reservedBytes,
          data.size,
          storage.freeBytes,
        );
        let courseId: string | undefined;
        if (data.courseSlug) {
          const course = await tx.course.findUnique({
            where: { slug: data.courseSlug },
            select: { id: true },
          });
          if (!course) fail(400, "课程标识无效");
          courseId = course.id;
        }
        return tx.importRecord.create({
          data: {
            owner: { connect: { id: ownerId } },
            key: data.key,
            metadataHash,
            sha256: data.sha256,
            size: data.size,
            resource: {
              create: {
                title: data.title,
                kind: data.kind,
                author: data.author,
                source: data.source,
                description: data.description,
                tags: data.tags,
                courseId,
                uploadedById: ownerId,
                format,
                fileSize: data.size,
                fileName: data.fileName,
                materialType: data.materialType,
                term: data.term,
                teacher: data.teacher,
                examYear: data.examYear,
                examType: data.examType,
                answerStatus: data.answerStatus,
                scope: data.scope,
                usageAdvice: data.usageAdvice,
              },
            },
          },
        });
      });
      return json(dto(record));
    }
    case "GET /imports/:id":
      return json(dto(await lookup(db, key, ownerId)));
    case "PUT /imports/:id/text": {
      const row = await lookup(db, key, ownerId);
      if (row.status === "PENDING") fail(409, "请先上传原文件");
      const asset = await db.asset.findFirst({
        where: { resourceId: row.resourceId, complete: true },
        orderBy: { order: "asc" },
      });
      if (!asset) fail(409, "原文件尚未就绪");
      return json(
        await savePreparedText(asset.id, await body(req, preparedTextSchema)),
      );
    }
    case "PUT /imports/:id/file": {
      if (
        req.headers.get("content-type")?.toLowerCase() !==
        "application/octet-stream"
      )
        fail(415, "请上传二进制文件");
      await ensureStorage();
      const uploadId = randomUUID();
      // Hold the global quota lock only for reservation and finalization, never for the stream.
      const row = await writeTransaction(
        async (tx) => {
          await lock(tx, 5);
          const row = await lookup(tx, key, ownerId);
          if (row.status !== "PENDING") return row;
          if (row.leaseUntil && row.leaseUntil > new Date())
            fail(409, "同一文件正在上传");
          const length = req.headers.get("content-length");
          if (
            length !== null &&
            (!/^\d+$/.test(length) || Number(length) !== row.size)
          )
            fail(422, "Content-Length 与元数据不符");
          const storage = await storageStats(tx);
          assertCapacity(
            storage.usedBytes,
            storage.reservedBytes,
            row.size,
            storage.freeBytes,
          );
          await tx.importRecord.update({
            where: { id: key },
            data: { uploadId, leaseUntil: new Date(Date.now() + leaseMs) },
          });
          return row;
        },
        { timeout: 30_000 },
      );
      if (row.status !== "PENDING") return json(dto(row));
      try {
        await streamAsset(
          req,
          uploadId,
          row.size,
          row.sha256,
          row.resource.format,
        );
        return json(
          dto(
            await writeTransaction(async (tx) => {
              await lock(tx, 5);
              await importer(req, tx);
              const changed = await tx.importRecord.updateMany({
                where: {
                  id: key,
                  uploadId,
                  status: "PENDING",
                  leaseUntil: { gt: new Date() },
                },
                data: { status: "UPLOADED", uploadId: null, leaseUntil: null },
              });
              if (!changed.count) fail(409, "上传已过期，请重试");
              await tx.resource.update({
                where: { id: row.resourceId },
                data: {
                  assetKey: uploadId,
                  assets: {
                    create: {
                      fileName: row.resource.fileName,
                      format: row.resource.format,
                      fileSize: row.size,
                      storageKey: uploadId,
                      sha256: row.sha256,
                      complete: true,
                    },
                  },
                },
              });
              return lookup(tx, key, ownerId);
            }),
          ),
        );
      } catch (error) {
        // Immutable completed blobs with an ambiguous commit are reconciled by maintenance.
        await db.importRecord.updateMany({
          where: { id: key, uploadId },
          data: { uploadId: null, leaseUntil: null },
        });
        throw error;
      }
    }
    case "POST /imports/:id/publish":
      return json(
        dto(
          await writeTransaction(async (tx) => {
            const row = await lookup(tx, key, ownerId);
            await publishResource(tx, row.resourceId, true);
            return lookup(tx, key, ownerId);
          }),
        ),
      );
    default:
      return missing();
  }
}
