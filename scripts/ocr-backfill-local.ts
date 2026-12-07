/**
 * Local batch OCR backfill script for large scanned PDF textbooks.
 * Uses local dsh-gateway (http://127.0.0.1:8326/v1) or configured OpenAI endpoint
 * to render PDF page ranges and produce prepared-text JSON for PUT /api/admin/assets/:id/text.
 *
 * Usage:
 *   npx tsx scripts/ocr-backfill-local.ts --file path/to/book.pdf --start 1 --end 40 --out backfill.json
 */
import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { z } from "zod";
import { textCacheVersion } from "../src/lib/prepared-text";

function parseArgs(argv: string[]) {
  const out: Record<string, string> = {};
  for (let i = 0; i < argv.length; i++) {
    if (argv[i].startsWith("--") && i + 1 < argv.length) {
      out[argv[i].slice(2)] = argv[i + 1];
      i++;
    }
  }
  return out;
}

async function renderPagePngDataUrl(pdfPath: string, pageNum: number) {
  const [{ createCanvas }, pdfjs] = await Promise.all([
    import("@napi-rs/canvas"),
    import("pdfjs-dist/legacy/build/pdf.mjs"),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(
    resolve("node_modules/pdfjs-dist/legacy/build/pdf.worker.mjs"),
  ).href;
  const bytes = await readFile(pdfPath);
  const task = pdfjs.getDocument({
    data: new Uint8Array(bytes),
    disableFontFace: true,
    useSystemFonts: false,
  });
  const doc = await task.promise;
  try {
    if (pageNum < 1 || pageNum > doc.numPages) return null;
    const page = await doc.getPage(pageNum);
    const vp = page.getViewport({ scale: 1.5 });
    const canvas = createCanvas(Math.round(vp.width), Math.round(vp.height));
    const ctx = canvas.getContext("2d");
    await page.render({
      canvas: canvas as unknown as HTMLCanvasElement,
      canvasContext: ctx as unknown as CanvasRenderingContext2D,
      viewport: vp,
    }).promise;
    page.cleanup();
    const buf = canvas.toBuffer("image/png");
    return `data:image/png;base64,${buf.toString("base64")}`;
  } finally {
    await task.destroy();
  }
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const filePath = args.file;
  if (!filePath) {
    console.error("Missing --file <pdf-path>");
    process.exit(1);
  }
  const start = Math.max(1, Number(args.start || 1));
  const end = Math.max(start, Number(args.end || start + 9));
  const outPath = args.out || "ocr-backfill.json";
  const baseUrl = (
    process.env.DSH_GATEWAY_URL ||
    process.env.DEEPSEEK_BASE_URL ||
    "http://127.0.0.1:8326/v1"
  ).replace(/\/+$/, "");
  const apiKey =
    process.env.OFM_GATEWAY_KEY || process.env.DEEPSEEK_API_KEY || "";
  const model = process.env.DSH_MODEL || "trae/deepseek-v4.1-flash";
  if (!apiKey) {
    console.error("Set OFM_GATEWAY_KEY or DEEPSEEK_API_KEY in environment.");
    process.exit(1);
  }

  const sha256 = createHash("sha256")
    .update(await readFile(filePath))
    .digest("hex");
  const chunks: { id: string; locator: string; text: string }[] = [];

  for (let p = start; p <= end; p += 4) {
    const batch: { page: number; url: string }[] = [];
    for (let k = p; k < Math.min(end + 1, p + 4); k++) {
      const url = await renderPagePngDataUrl(filePath, k);
      if (url) batch.push({ page: k, url });
    }
    if (!batch.length) break;
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content:
              '你是教材扫描件 OCR 助手。提取每页标题、定理、公式与正文要点，严格输出 JSON：{"pages":[{"page":页码,"text":"内容"}]}。',
          },
          {
            role: "user",
            content: [
              {
                type: "text",
                text: `提取第 ${batch.map((b) => b.page).join("、")} 页文本：`,
              },
              ...batch.map((b) => ({
                type: "image_url",
                image_url: { url: b.url, detail: "low" },
              })),
            ],
          },
        ],
      }),
    });
    if (!res.ok) {
      throw new Error(`Model request failed (${res.status}) at page ${p}`);
    }
    const body = (await res.json()) as {
      choices: { message: { content: string } }[];
    };
    const parsed = z
      .object({
        pages: z.array(
          z.object({
            page: z.number().int().min(1),
            text: z.string().trim().min(1),
          }),
        ),
      })
      .parse(JSON.parse(body.choices[0].message.content));
    for (const item of parsed.pages) {
      chunks.push({
        id: `ocr-p${item.page}`,
        locator: `第 ${item.page} 页`,
        text: item.text,
      });
    }
    console.log(`Backfilled pages ${batch[0].page}-${batch[batch.length - 1].page}`);
  }

  await writeFile(
    outPath,
    JSON.stringify(
      {
        version: textCacheVersion,
        source: "model-backfill",
        sourceSha256: sha256,
        truncated: false,
        chunks,
      },
      null,
      2,
    ),
    "utf8",
  );
  console.log(`Saved ${chunks.length} chunks to ${outPath}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
