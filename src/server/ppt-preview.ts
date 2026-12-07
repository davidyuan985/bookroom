import { execFile } from "node:child_process";
import { constants } from "node:fs";
import { copyFile, mkdir, mkdtemp, rename, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { FileFormat } from "@prisma/client";
import { fail } from "./errors";
import { BoundedQueue } from "./write-queue";

const execFileAsync = promisify(execFile);
const previewQueue = new BoundedQueue(1);
const inFlight = new Map<string, Promise<string>>();

/** Converts a stored PPT/PPTX blob to a cached PDF for safe in-browser slide preview. */
export async function ensureSlidePreviewPdf(
  dataRoot: string,
  blobPath: string,
  storageKey: string,
  format: FileFormat,
): Promise<{ path: string; size: number }> {
  if (format !== "ppt" && format !== "pptx") {
    fail(400, "仅支持 PPT/PPTX 幻灯片预览转换");
  }
  const previewDir = join(/*turbopackIgnore: true*/ dataRoot, "previews");
  const targetPath = join(previewDir, `${storageKey}.pdf`);

  try {
    const info = await stat(targetPath);
    if (info.isFile() && info.size > 0) {
      return { path: targetPath, size: info.size };
    }
  } catch {
    // Cache miss; generate below.
  }

  let task = inFlight.get(storageKey);
  if (!task) {
    task = previewQueue
      .run(async () => {
        try {
          const existing = await stat(targetPath);
          if (existing.isFile() && existing.size > 0) return targetPath;
        } catch {
          // Proceed with conversion.
        }
        await mkdir(previewDir, { mode: 0o700, recursive: true });
        const workDir = await mkdtemp(join(tmpdir(), "bookroom-ppt-"));
        const inputPath = join(workDir, `${storageKey}.${format}`);
        const outputPath = join(workDir, `${storageKey}.pdf`);
        const profileDir = join(tmpdir(), "bookroom-lo-profile");
        try {
          await copyFile(blobPath, inputPath, constants.COPYFILE_FICLONE);
          await execFileAsync(
            "soffice",
            [
              "--headless",
              "--nologo",
              "--nodefault",
              "--nofirststartwizard",
              `-env:UserInstallation=file://${profileDir}`,
              "--convert-to",
              "pdf",
              "--outdir",
              workDir,
              inputPath,
            ],
            {
              timeout: 60_000,
              maxBuffer: 4 * 1024 * 1024,
              env: { ...process.env, HOME: tmpdir() },
            },
          );
          const outInfo = await stat(outputPath);
          if (!outInfo.isFile() || outInfo.size <= 0) {
            throw new Error("Empty converted PDF");
          }
          await rename(outputPath, targetPath);
          return targetPath;
        } catch (err) {
          const code = (err as NodeJS.ErrnoException)?.code;
          if (code === "ENOENT") {
            fail(503, "服务器未安装 LibreOffice 预览组件，请下载原文件查看");
          }
          fail(500, "幻灯片预览生成失败，请下载原文件查看");
        } finally {
          await rm(workDir, { recursive: true, force: true }).catch(() => {});
        }
      })
      .finally(() => {
        inFlight.delete(storageKey);
      });
    inFlight.set(storageKey, task);
  }

  const finalPath = await task;
  const info = await stat(finalPath);
  return { path: finalPath, size: info.size };
}
