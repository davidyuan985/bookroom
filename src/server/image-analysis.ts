import sharp from "sharp";
import { assetPath } from "./storage";
import { fail } from "./errors";
sharp.cache({ memory: 64, files: 0, items: 20 });
sharp.concurrency(2);
export async function analysisCopy(key: string, side = 1024) {
  try {
    let buffer = await sharp(assetPath(key, "blob"), {
      limitInputPixels: 20_000_000,
      sequentialRead: true,
    })
      .rotate()
      .resize({
        width: Math.min(1300, side),
        height: Math.min(1300, side),
        fit: "inside",
        withoutEnlargement: true,
      })
      .flatten({ background: "#ffffff" })
      .jpeg({ quality: 72, mozjpeg: false })
      .toBuffer();
    if (buffer.length > 512000)
      buffer = await sharp(buffer)
        .resize({
          width: 800,
          height: 800,
          fit: "inside",
          withoutEnlargement: true,
        })
        .jpeg({ quality: 48 })
        .toBuffer();
    if (buffer.length > 512000) fail(422, "图片分析副本过大");
    return "data:image/jpeg;base64," + buffer.toString("base64");
  } catch (error) {
    if (error instanceof Error && error.name === "HttpError") throw error;
    fail(422, "图片无法分析或超过像素限制");
  }
}
import { readFile, stat } from "node:fs/promises";
export async function pdfAnalysisCopies(
  key: string,
  pages = [1, 2, 3],
  side = 1024,
) {
  const path = assetPath(key, "blob");
  if ((await stat(path)).size > 128 * 1024 ** 2)
    fail(413, "扫描PDF分析仅支持128MiB以内的文件");
  const canvas = await import("@napi-rs/canvas");
  Object.assign(globalThis, {
    DOMMatrix: canvas.DOMMatrix,
    ImageData: canvas.ImageData,
    Path2D: canvas.Path2D,
  });
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const task = pdfjs.getDocument({
    data: new Uint8Array(await readFile(path)),
    disableFontFace: true,
    useSystemFonts: false,
    disableAutoFetch: true,
    disableStream: true,
  });
  const deadline = setTimeout(() => void task.destroy(), 30000);
  try {
    const doc = await task.promise;
    const images: { page: number; url: string }[] = [];
    for (const number of pages.slice(0, 8)) {
      if (number < 1 || number > doc.numPages) continue;
      const page = await doc.getPage(number);
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({
        scale: Math.min(side / original.width, side / original.height, 1.5),
      });
      const target = canvas.createCanvas(
        Math.max(1, Math.ceil(viewport.width)),
        Math.max(1, Math.ceil(viewport.height)),
      );
      const rendering = page.render({
        canvas: target as unknown as HTMLCanvasElement,
        canvasContext: target.getContext(
          "2d",
        ) as unknown as CanvasRenderingContext2D,
        viewport,
        annotationMode: 0,
      });
      const timer = setTimeout(() => rendering.cancel(), 5000);
      try {
        await rendering.promise;
        const bytes = await sharp(target.toBuffer("image/png"))
          .flatten({ background: "#fff" })
          .jpeg({ quality: 65 })
          .toBuffer();
        if (bytes.length > 512000) fail(422, "PDF分析副本过大");
        images.push({
          page: number,
          url: "data:image/jpeg;base64," + bytes.toString("base64"),
        });
      } finally {
        clearTimeout(timer);
        page.cleanup();
      }
    }
    return { totalPages: doc.numPages, images };
  } finally {
    clearTimeout(deadline);
    await task.destroy();
  }
}
