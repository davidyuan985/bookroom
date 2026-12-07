import type { ReadStream } from "node:fs";
import { toWebBytes } from "./byte-stream";
import type { Member } from "./auth";
import { accessibleResource } from "./uploads";
import { openAsset, serveFile } from "./storage";
import { db } from "./db";
import { fail, HttpError } from "./errors";
import { canAccessScopedItem } from "./visibility";

let activeZipJobs = 0;
const MAX_ZIP_CONCURRENCY = 4;

export async function awaitZipSlot(signal: AbortSignal, timeoutMs = 4000) {
  const deadline = Date.now() + timeoutMs;
  while (activeZipJobs >= MAX_ZIP_CONCURRENCY) {
    if (signal.aborted) fail(400, "下载请求已取消");
    if (Date.now() >= deadline) {
      throw new HttpError(429, "当前有多位同学同时打包下载，请数秒后重试", {
        "Retry-After": "5",
      });
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

type ZipEntrySpec = {
  storageKey: string | null;
  fileSize: number;
  archiveName: string;
};

function sanitizeZipPart(name: string) {
  return name.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").trim() || "file";
}

async function streamAssetsAsZip(
  req: Request,
  entries: ZipEntrySpec[],
  zipTitle: string,
): Promise<Response> {
  await awaitZipSlot(req.signal);
  if (req.signal.aborted) fail(400, "下载请求已取消");
  activeZipJobs++;
  return (async () => {
    let archive: import("archiver").ZipArchive;
    try {
      const { ZipArchive } = await import("archiver");
      archive = new ZipArchive({ zlib: { level: 0 } });
    } catch (error) {
      activeZipJobs = Math.max(0, activeZipJobs - 1);
      throw error;
    }
    let aborted = false;
    let released = false;
    const sources = new Set<ReadStream>();
    const release = () => {
      if (released) return;
      released = true;
      aborted = true;
      activeZipJobs = Math.max(0, activeZipJobs - 1);
      req.signal.removeEventListener("abort", abort);
      for (const source of sources) source.destroy();
      sources.clear();
    };
    const abort = () => {
      aborted = true;
      archive.abort();
      archive.destroy();
      release();
    };
    req.signal.addEventListener("abort", abort, { once: true });
    archive.once("end", release);
    archive.once("close", release);
    archive.once("error", release);
    if (req.signal.aborted) abort();
    void (async () => {
      try {
        for (const item of entries) {
          if (aborted) break;
          const f = await openAsset(item.storageKey, item.fileSize);
          if (aborted) {
            await f.close();
            break;
          }
          const source = f.createReadStream({ autoClose: true });
          sources.add(source);
          source.once("close", () => sources.delete(source));
          archive.append(source, { name: item.archiveName });
        }
        await archive.finalize();
      } catch (e) {
        archive.destroy(e instanceof Error ? e : new Error("ZIP failed"));
      }
    })();
    return new Response(toWebBytes(archive), {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="bundle.zip"; filename*=UTF-8''${encodeURIComponent(sanitizeZipPart(zipTitle) + ".zip")}`,
        "cache-control": "private, no-store",
        "x-content-type-options": "nosniff",
      },
    });
  })();
}

export async function downloadResource(
  req: Request,
  key: string,
  user: Member,
) {
  const r = await accessibleResource(key, user);
  if (r.status !== "PUBLISHED") fail(404, "资源不存在");
  if (r.assets.length <= 1)
    return serveFile(
      new Request(new URL("/api/files/" + key + "?download=1", req.url), {
        headers: req.headers,
      }),
      key,
      user,
    );
  const entries: ZipEntrySpec[] = r.assets.map((a) => ({
    storageKey: a.storageKey,
    fileSize: a.fileSize,
    archiveName:
      String(a.order + 1).padStart(2, "0") + "-" + sanitizeZipPart(a.fileName),
  }));
  return streamAssetsAsZip(req, entries, r.title);
}

const MAX_BATCH_RESOURCES = 40;
const MAX_BATCH_BYTES = 512 * 1024 * 1024;

export async function packageResourcesAsZip(
  req: Request,
  resourceIds: string[],
  user: Member,
  zipTitle?: string,
) {
  const uniqueIds = [...new Set(resourceIds)];
  if (!uniqueIds.length) fail(400, "请先选择需要下载的资料");
  if (uniqueIds.length > MAX_BATCH_RESOURCES)
    fail(400, `单次最多打包 ${MAX_BATCH_RESOURCES} 份资料`);

  const candidates = await db.resource.findMany({
    where: { id: { in: uniqueIds }, status: "PUBLISHED" },
    select: {
      id: true,
      title: true,
      format: true,
      fileName: true,
      fileSize: true,
      assetKey: true,
      uploadedById: true,
      visibility: true,
      audienceIds: true,
      assets: {
        where: { complete: true },
        orderBy: [{ order: "asc" }, { id: "asc" }],
        select: { storageKey: true, fileSize: true, fileName: true, order: true },
      },
    },
  });
  const rows = candidates.filter((r) => canAccessScopedItem(r, user));
  if (!rows.length) fail(404, "未找到可下载的已发布资料");

  const entries: ZipEntrySpec[] = [];
  const usedNames = new Set<string>();
  let totalBytes = 0;

  for (const r of rows) {
    const assetList = r.assets.length
      ? r.assets
      : r.assetKey
        ? [
            {
              storageKey: r.assetKey,
              fileSize: r.fileSize,
              fileName: r.fileName || `${r.title}.${r.format}`,
              order: 0,
            },
          ]
        : [];
    for (const a of assetList) {
      totalBytes += a.fileSize;
      if (totalBytes > MAX_BATCH_BYTES)
        fail(413, "所选文件总大小超过单次 512MiB 打包上限，请分批下载");
      const rawName = sanitizeZipPart(a.fileName || `${r.title}.${r.format}`);
      let candidate =
        assetList.length > 1
          ? `${sanitizeZipPart(r.title)}/${String(a.order + 1).padStart(2, "0")}-${rawName}`
          : rawName;
      let suffix = 2;
      while (usedNames.has(candidate.toLowerCase())) {
        const dot = candidate.lastIndexOf(".");
        candidate =
          dot > 0
            ? `${candidate.slice(0, dot)} (${suffix})${candidate.slice(dot)}`
            : `${candidate} (${suffix})`;
        suffix++;
      }
      usedNames.add(candidate.toLowerCase());
      entries.push({
        storageKey: a.storageKey,
        fileSize: a.fileSize,
        archiveName: candidate,
      });
    }
  }

  if (!entries.length) fail(404, "所选资料暂无可下载文件");
  return streamAssetsAsZip(
    req,
    entries,
    zipTitle?.trim() || `书房资料打包-${rows.length}份`,
  );
}

export async function batchDownloadResources(
  req: Request,
  resourceIds: string[],
  user: Member,
) {
  return packageResourcesAsZip(req, resourceIds, user);
}
