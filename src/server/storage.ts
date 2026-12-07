import { constants } from "node:fs";
import {
  mkdir,
  open,
  readdir,
  statfs,
  lstat,
  rm,
  rename,
} from "node:fs/promises";
import { join, resolve, dirname } from "node:path";
import { Readable } from "node:stream";
import { createHash } from "node:crypto";
import { db, type Tx } from "./db";
import { fail, missing } from "./errors";
import { byteRange, freeFloor, quotaBytes } from "./storage-rules";
import type { FileFormat } from "@prisma/client";
import { toWebBytes } from "./byte-stream";
import type { Member } from "./auth";
import { canAccessScopedItem } from "./visibility";
import { ensureSlidePreviewPdf } from "./ppt-preview";

const safeId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const storageName = /^([a-f0-9-]{36})\.(part|blob)$/i;
const uploadMs = 15 * 60_000;
export const leaseMs = uploadMs + 60_000;
export function dataDir() {
  if (!process.env.DATA_DIR) throw new Error("DATA_DIR is required");
  return resolve(process.env.DATA_DIR);
}
export function assetPath(key: string, ext: "part" | "blob") {
  if (!safeId.test(key)) throw new Error("Invalid internal asset identifier");
  return join(/*turbopackIgnore: true*/ dataDir(), key + "." + ext);
}
export async function ensureStorage() {
  await mkdir(dataDir(), { mode: 0o700, recursive: true });
}
function absent(error: unknown) {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}
async function freeBytes() {
  let directory = dataDir();
  while (true) {
    try {
      const stats = await statfs(directory, { bigint: true });
      return Number(stats.bavail * stats.bsize);
    } catch (error) {
      const parent = dirname(directory);
      if (!absent(error) || parent === directory) throw error;
      directory = parent;
    }
  }
}
async function entries() {
  try {
    return await readdir(dataDir(), { withFileTypes: true });
  } catch (error) {
    if (absent(error)) return [];
    throw error;
  }
}
// Include interrupted/orphaned files in disk usage. Active uploads are charged their
// declared size once, even while some of their bytes already exist on disk.
export async function storageStats(tx: Tx) {
  const leases = await tx.importRecord.findMany({
    where: { leaseUntil: { gt: new Date() } },
    select: { uploadId: true, size: true },
  });
  const remaining = new Map(leases.map((row) => [row.uploadId!, row.size]));
  const pending = await tx.asset.findMany({
    where: { complete: false, resource: { status: "DRAFT" } },
    select: { storageKey: true, fileSize: true },
  });
  for (const row of pending)
    if (row.storageKey) remaining.set(row.storageKey, row.fileSize);
  let usedBytes = 0;
  for (const entry of await entries()) {
    const match = storageName.exec(entry.name);
    if (!match || !safeId.test(match[1]) || !entry.isFile()) continue;
    try {
      const size = (await lstat(join(dataDir(), entry.name))).size;
      usedBytes += size;
      if (remaining.has(match[1]))
        remaining.set(match[1], Math.max(0, remaining.get(match[1])! - size));
    } catch (error) {
      if (!absent(error)) throw error;
    }
  }
  return {
    usedBytes,
    quotaBytes,
    freeBytes: await freeBytes(),
    reservedBytes: [...remaining.values()].reduce((a, b) => a + b, 0),
  };
}

export async function streamAsset(
  req: Request,
  key: string,
  size: number,
  expectedHash: string,
  format: FileFormat,
) {
  if (!req.body) fail(400, "上传内容为空");
  const reader = req.body.getReader();
  let expired = false;
  const stop = () => {
    expired = true;
    void reader.cancel().catch(() => {});
  };
  req.signal.addEventListener("abort", stop, { once: true });
  const deadline = setTimeout(stop, uploadMs);
  const temp = assetPath(key, "part");
  try {
    const file = await open(temp, "wx", 0o600);
    try {
      const hash = createHash("sha256");
      const decoder =
        format === "txt" ? new TextDecoder("utf-8", { fatal: true }) : null;
      let count = 0,
        nextDiskCheck = 0;
      for (;;) {
        if (expired || req.signal.aborted) fail(408, "上传已中断或超时");
        const chunk = await reader.read();
        if (expired || req.signal.aborted) fail(408, "上传已中断或超时");
        if (chunk.done) break;
        count += chunk.value.byteLength;
        if (count > size) fail(413, "实际数据超出声明大小");
        if (count >= nextDiskCheck) {
          if ((await freeBytes()) - chunk.value.byteLength < freeFloor)
            fail(507, "磁盘空间不足");
          nextDiskCheck = count + 8 * 1024 ** 2;
        }
        hash.update(chunk.value);
        if (decoder) {
          try {
            decoder.decode(chunk.value, { stream: true });
          } catch {
            fail(422, "TXT 文件需要使用 UTF-8 编码");
          }
        }
        await file.writeFile(chunk.value);
      }
      if (decoder) {
        try {
          decoder.decode();
        } catch {
          fail(422, "TXT 文件需要使用 UTF-8 编码");
        }
      }
      if (count !== size || hash.digest("hex") !== expectedHash)
        fail(422, "实际大小或 SHA-256 与元数据不符");
      await file.sync();
    } finally {
      await file.close();
    }
    await rename(temp, assetPath(key, "blob"));
    // Persist the new directory entry before the database starts referencing it.
    if (process.platform !== "win32") {
      const dir = await open(dataDir(), constants.O_RDONLY);
      try {
        await dir.sync();
      } finally {
        await dir.close();
      }
    }
  } finally {
    clearTimeout(deadline);
    req.signal.removeEventListener("abort", stop);
    void reader.cancel().catch(() => {});
    reader.releaseLock();
    await rm(temp, { force: true });
  }
}
export async function openAsset(key: string | null, size: number) {
  if (!key) missing();
  const file = await open(
    assetPath(key, "blob"),
    constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0),
  ).catch((error) => {
    if (absent(error) || (error as NodeJS.ErrnoException).code === "ELOOP")
      missing();
    throw error;
  });
  try {
    const stats = await file.stat();
    if (!stats.isFile() || stats.size !== size) missing();
    return file;
  } catch (error) {
    await file.close();
    throw error;
  }
}
export async function verifyAsset(key: string | null, size: number) {
  const file = await openAsset(key, size);
  await file.close();
}
const types: Record<FileFormat, string> = {
  jpg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  pdf: "application/pdf",
  epub: "application/epub+zip",
  txt: "text/plain; charset=utf-8",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  mp3: "audio/mpeg",
};
export async function serveFile(
  req: Request,
  resourceId: string,
  user?: Pick<Member, "id" | "role">,
) {
  const r = await db.resource.findFirst({
    where: { id: resourceId, status: "PUBLISHED" },
    select: {
      assetKey: true,
      fileSize: true,
      title: true,
      format: true,
      uploadedById: true,
      visibility: true,
      audienceIds: true,
    },
  });
  if (!r) missing();
  if (user && !canAccessScopedItem(r, user)) missing();
  return serveStored(
    req,
    r.assetKey,
    r.fileSize,
    r.title + "." + r.format,
    r.format,
  );
}
export async function serveStored(
  req: Request,
  key: string | null,
  size: number,
  name: string,
  format: FileFormat,
) {
  const reqUrl = new URL(req.url);
  const wantSlidePdf =
    reqUrl.searchParams.get("preview") === "pdf" &&
    (format === "ppt" || format === "pptx");
  let effectiveFormat: FileFormat = format;
  let effectiveSize = size;
  let previewFilePath: string | null = null;
  if (wantSlidePdf) {
    if (!key) missing();
    const preview = await ensureSlidePreviewPdf(
      dataDir(),
      assetPath(key, "blob"),
      key,
      format,
    );
    previewFilePath = preview.path;
    effectiveSize = preview.size;
    effectiveFormat = "pdf";
  }

  const r = {
    assetKey: key,
    fileSize: effectiveSize,
    title: wantSlidePdf ? name.replace(/\.(pptx?|PPTX?)$/, "") + ".pdf" : name,
    format: effectiveFormat,
  };
  const rangeHeader = req.headers.get("range");
  const [start, end] =
    rangeHeader === null
      ? [0, r.fileSize - 1]
      : byteRange(rangeHeader, r.fileSize);
  const download =
    !wantSlidePdf &&
    (reqUrl.searchParams.get("download") === "1" ||
      ["docx", "xlsx", "ppt", "pptx", "mp3"].includes(r.format));
  const fileName = encodeURIComponent(
    r.title.toWellFormed().replace(/[\\/:*?"<>|\x00-\x1F]/g, "_"),
  ).replace(/['()*]/g, (c) => "%" + c.charCodeAt(0).toString(16));
  const headers = new Headers({
    "Content-Type": types[r.format],
    "Accept-Ranges": "bytes",
    "Content-Length": String(end - start + 1),
    "Content-Disposition":
      (download ? "attachment" : "inline") +
      '; filename="resource.' +
      r.format +
      "\"; filename*=UTF-8''" +
      fileName,
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "sandbox; default-src 'none'",
    "Cross-Origin-Resource-Policy": "same-origin",
  });
  if (rangeHeader !== null)
    headers.set(
      "Content-Range",
      "bytes " + start + "-" + end + "/" + r.fileSize,
    );
  const file = previewFilePath
    ? await open(previewFilePath, "r")
    : await openAsset(r.assetKey, r.fileSize);
  if (req.method === "HEAD") {
    await file.close();
    return new Response(null, {
      status: rangeHeader === null ? 200 : 206,
      headers,
    });
  }
  const stream = file.createReadStream({ start, end, autoClose: true });
  const abort = () => stream.destroy();
  req.signal.addEventListener("abort", abort, { once: true });
  stream.once("close", () => req.signal.removeEventListener("abort", abort));
  if (req.signal.aborted) stream.destroy();
  return new Response(toWebBytes(stream), {
    status: rangeHeader === null ? 200 : 206,
    headers,
  });
}

export async function removeOrphanFiles(tx: Tx) {
  const before = Date.now() - 24 * 3600_000;
  let removed = 0;
  for (const entry of await entries()) {
    const match = storageName.exec(entry.name);
    if (!match || !safeId.test(match[1]) || !entry.isFile()) continue;
    const path = assetPath(match[1], match[2] as "part" | "blob");
    try {
      if ((await lstat(path)).mtimeMs >= before) continue;
      if (
        await tx.asset.findFirst({
          where: { storageKey: match[1] },
          select: { id: true },
        })
      )
        continue;
      if (
        await tx.resource.findFirst({
          where: { assetKey: match[1] },
          select: { id: true },
        })
      )
        continue;
      if (
        await tx.importRecord.findFirst({
          where: { uploadId: match[1], leaseUntil: { gt: new Date() } },
          select: { id: true },
        })
      )
        continue;
      await rm(path, { force: true });
      removed++;
    } catch (error) {
      if (!absent(error)) throw error;
    }
  }
  return removed;
}
