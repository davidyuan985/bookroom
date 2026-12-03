import type { ReadStream } from "node:fs";
import { toWebBytes } from "./byte-stream";
import type { Member } from "./auth";
import { accessibleResource } from "./uploads";
import { openAsset, serveFile } from "./storage";
import { fail } from "./errors";
let zipActive = false;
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
    );
  if (zipActive) fail(429, "已有资料正在打包，请稍后重试");
  if (req.signal.aborted) fail(400, "下载请求已取消");
  zipActive = true;
  let archive: import("archiver").ZipArchive;
  try {
    const { ZipArchive } = await import("archiver");
    archive = new ZipArchive({ zlib: { level: 0 } });
  } catch (error) {
    zipActive = false;
    throw error;
  }
  let aborted = false;
  let released = false;
  const sources = new Set<ReadStream>();
  const release = () => {
    if (released) return;
    released = true;
    aborted = true;
    zipActive = false;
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
      for (const a of r.assets) {
        if (aborted) break;
        const f = await openAsset(a.storageKey, a.fileSize);
        if (aborted) {
          await f.close();
          break;
        }
        const source = f.createReadStream({ autoClose: true });
        sources.add(source);
        source.once("close", () => sources.delete(source));
        archive.append(source, {
          name:
            String(a.order + 1).padStart(2, "0") +
            "-" +
            a.fileName.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_"),
        });
      }
      await archive.finalize();
    } catch (e) {
      archive.destroy(e instanceof Error ? e : new Error("ZIP failed"));
    }
  })();
  return new Response(toWebBytes(archive), {
    headers: {
      "content-type": "application/zip",
      "content-disposition": `attachment; filename="resource.zip"; filename*=UTF-8''${encodeURIComponent(r.title + ".zip")}`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
