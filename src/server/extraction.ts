import { readArchiveText } from "./archive-text";
import { XMLParser } from "fast-xml-parser";
import { readFile } from "node:fs/promises";
import { db } from "./db";
import { assetPath, dataDir } from "./storage";
import { ensureSlidePreviewPdf } from "./ppt-preview";
import { fail } from "./errors";
import { isImage } from "./resource-fields";
import { contentPolicy } from "./content-policy";
import { preparedResourceText } from "./prepared-text";
import { textCacheVersion } from "../lib/prepared-text";
export type TextChunk = { id: string; locator: string; text: string };
export type Extracted = { chunks: TextChunk[]; truncated: boolean };
const maxText = 120000,
  maxInput = 128 * 1024 ** 2;
export const extractionVersion = textCacheVersion;
let extracting = 0;
const parser = new XMLParser({
  ignoreAttributes: true,
  processEntities: false,
  trimValues: false,
});
function texts(node: unknown): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(texts).join(" ");
  if (node && typeof node === "object")
    return Object.entries(node)
      .filter(
        ([k]) =>
          !k.startsWith("@") && !["w:instrText", "script", "style"].includes(k),
      )
      .map(([, v]) => texts(v))
      .join(" ");
  return "";
}
export async function extractBytes(
  bytes: Buffer,
  format: string,
  assetId = "text",
  limits?: { maxText?: number; maxInput?: number; maxPages?: number },
): Promise<Extracted> {
  const textLimit = limits?.maxText ?? maxText;
  const inputLimit = limits?.maxInput ?? maxInput;
  const pageLimit = limits?.maxPages ?? 600;
  let truncated = false;
  const chunks: TextChunk[] = [];
  let count = 0;
  function add(value: string, locator: string) {
    const clean = value
      .replace(/\x00/g, "")
      .replace(/[ \t]+/g, " ")
      .trim();
    if (!clean) return;
    const remaining = textLimit - count;
    if (clean.length > remaining) truncated = true;
    const text = clean.slice(0, Math.max(0, remaining));
    for (let i = 0; i < text.length; i += 2000)
      chunks.push({
        id: assetId + "-" + chunks.length,
        locator:
          locator +
          (text.length > 2000 ? " · 段" + (Math.floor(i / 2000) + 1) : ""),
        text: text.slice(i, i + 2000),
      });
    count += text.length;
  }
  if (bytes.length > inputLimit) return { chunks: [], truncated: true };
  if (format === "txt") {
    add(new TextDecoder("utf-8", { fatal: true }).decode(bytes), "正文");
  } else if (["docx", "epub", "pptx", "xlsx"].includes(format)) {
    const archive = await readArchiveText(bytes, (n) =>
      format === "docx"
        ? /^word\/document\.xml$/.test(n)
        : format === "pptx"
          ? /^ppt\/slides\/slide\d+\.xml$/.test(n)
          : format === "xlsx"
            ? /^xl\/(sharedStrings\.xml|worksheets\/sheet\d+\.xml)$/.test(n)
            : /\.(xhtml|html|htm)$/i.test(n),
    );
    truncated ||= archive.truncated;
    if (format === "xlsx") {
      const xmlParser = new XMLParser({
        ignoreAttributes: false,
        attributeNamePrefix: "@",
        removeNSPrefix: true,
        processEntities: false,
        parseTagValue: false,
      });
      const array = (v: any): any[] =>
        v === undefined ? [] : Array.isArray(v) ? v : [v];
      const sst = archive.parts.get("xl/sharedStrings.xml");
      let shared: string[] = [];
      if (sst && !/<!DOCTYPE|<!ENTITY/i.test(sst))
        shared = array(xmlParser.parse(sst)?.sst?.si).map((v) => texts(v));
      for (const [name, xml] of archive.parts) {
        if (!/^xl\/worksheets\//.test(name) || /<!DOCTYPE|<!ENTITY/i.test(xml))
          continue;
        const rows = array(xmlParser.parse(xml)?.worksheet?.sheetData?.row);
        const sheet = /sheet(\d+)/.exec(name)?.[1] ?? "?";
        for (const [index, row] of rows.slice(0, 10000).entries()) {
          const cells: string[] = [];
          for (const [column, cell] of array(row.c).slice(0, 500).entries()) {
            const coordinate = String(cell["@r"] ?? "列" + (column + 1));
            const raw = texts(cell.v);
            let value = raw;
            if (cell["@t"] === "s") {
              const at = Number(raw);
              if (
                !/^\d+$/.test(raw) ||
                !Number.isSafeInteger(at) ||
                at >= shared.length
              ) {
                value = "共享文本缺失";
                truncated = true;
              } else value = shared[at];
            } else if (cell["@t"] === "inlineStr") value = texts(cell.is);
            if (value) cells.push(coordinate + "=" + value);
          }
          add(
            cells.join("；"),
            "工作表 " +
              sheet +
              " · 第 " +
              String(row["@r"] ?? index + 1) +
              " 行",
          );
          if (count >= textLimit) break;
        }
        if (rows.length > 10000) truncated = true;
        if (count >= textLimit) break;
      }
    } else
      for (const [name, xml] of archive.parts) {
        if (/<!DOCTYPE|<!ENTITY/i.test(xml)) {
          truncated = true;
          continue;
        }
        const text =
          format === "epub"
            ? xml
                .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, "")
                .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, "")
                .replace(/<[^>]*>/g, " ")
                .replace(/&nbsp;/g, " ")
            : texts(parser.parse(xml));
        add(
          text,
          format === "pptx"
            ? "幻灯片 " + /\d+/.exec(name)?.[0]
            : format === "docx"
              ? "文档正文"
              : "章节 " + ([...archive.parts.keys()].indexOf(name) + 1),
        );
        if (count >= textLimit) break;
      }
  } else if (format === "pdf") {
    const canvas = await import("@napi-rs/canvas");
    Object.assign(globalThis, {
      DOMMatrix: canvas.DOMMatrix,
      ImageData: canvas.ImageData,
      Path2D: canvas.Path2D,
    });
    const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
    const task = pdfjs.getDocument({
      data: new Uint8Array(bytes),
      disableFontFace: true,
      useSystemFonts: false,
    });
    const doc = await task.promise;
    try {
      try {
        const outline = await doc.getOutline();
        if (Array.isArray(outline) && outline.length > 0) {
          const tocLines: string[] = [];
          const walkOutline = (items: typeof outline, depth = 0) => {
            for (const item of items) {
              if (tocLines.length >= 120) break;
              const title = (item.title || "").trim();
              if (title) tocLines.push(`${"  ".repeat(Math.min(depth, 3))}- ${title}`);
              if (Array.isArray(item.items) && item.items.length) {
                walkOutline(item.items, depth + 1);
              }
            }
          };
          walkOutline(outline);
          if (tocLines.length) {
            add(tocLines.join("\n"), "全书目录");
          }
        }
      } catch {
        // Ignore missing/malformed PDF outline
      }
      const pages = Math.min(doc.numPages, pageLimit);
      if (doc.numPages > pages) truncated = true;
      for (let i = 1; i <= pages; i++) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        add(
          content.items.map((v) => ("str" in v ? v.str : "")).join(" "),
          "第 " + i + " 页",
        );
        page.cleanup();
        if (count >= textLimit) break;
      }
      if (!chunks.length) truncated = true;
    } finally {
      await task.destroy();
    }
  }
  return { chunks, truncated };
}
export async function resourceText(resourceId: string): Promise<Extracted> {
  const policy = contentPolicy();
  if (!policy.cloudProcessing && !policy.lightArrange)
    return preparedResourceText(resourceId);
  const lightOnly = !policy.cloudProcessing;
  if (extracting >= (lightOnly ? 1 : 2)) fail(429, "文本提取繁忙，请稍后重试");
  const extractLimits = lightOnly
    ? { maxInput: 64 * 1024 ** 2, maxPages: 120, maxText: 180000 }
    : { maxInput: 128 * 1024 ** 2, maxPages: 600, maxText: 450000 };
  extracting++;
  try {
    const resource = await db.resource.findUniqueOrThrow({
      where: { id: resourceId },
      include: {
        assets: { where: { complete: true }, orderBy: { order: "asc" } },
      },
    });
    const assets = resource.assets.length
      ? resource.assets
      : resource.assetKey
        ? [
            {
              id: resource.id,
              storageKey: resource.assetKey,
              fileSize: resource.fileSize,
              format: resource.format,
              textCache: null,
            },
          ]
        : [];
    let remaining = extractLimits?.maxText ?? maxText;
    const result: Extracted = { chunks: [], truncated: false };
    for (const asset of assets) {
      if (!asset.storageKey) continue;
      if (isImage(asset.format)) {
        result.truncated = true;
        continue;
      }
      let extracted: Extracted;
      const cached = asset.textCache as
        (Extracted & { version?: number }) | null;
      if (cached?.version === extractionVersion) extracted = cached;
      else {
        if (asset.fileSize > (extractLimits?.maxInput ?? maxInput)) {
          result.truncated = true;
          continue;
        }
        try {
          if (asset.format === "ppt") {
            const pdf = await ensureSlidePreviewPdf(
              dataDir(),
              assetPath(asset.storageKey, "blob"),
              asset.storageKey,
              "ppt",
            );
            const raw = await extractBytes(
              await readFile(pdf.path),
              "pdf",
              asset.id,
              extractLimits,
            );
            extracted = {
              truncated: raw.truncated,
              chunks: raw.chunks.map((c) => ({
                ...c,
                locator: c.locator.replace(/^第 (\d+) 页/, "幻灯片 $1"),
              })),
            };
          } else {
            extracted = await extractBytes(
              await readFile(assetPath(asset.storageKey, "blob")),
              asset.format,
              asset.id,
              extractLimits,
            );
          }
        } catch {
          extracted = { chunks: [], truncated: true };
        }
        if (resource.assets.some((a) => a.id === asset.id))
          await db.asset.update({
            where: { id: asset.id },
            data: { textCache: { ...extracted, version: extractionVersion } },
          });
      }
      result.truncated ||= extracted.truncated;
      for (const c of extracted.chunks) {
        if (remaining <= 0) {
          result.truncated = true;
          break;
        }
        const text = c.text.slice(0, remaining);
        result.chunks.push({ ...c, text });
        remaining -= text.length;
      }
    }
    if (assets.some((a) => isImage(a.format)) && resource.suggestion) {
      const summary = JSON.stringify(resource.suggestion).slice(
        0,
        Math.min(remaining, 4000),
      );
      if (summary)
        result.chunks.push({
          id: "caption",
          locator: "AI整理建议（仅供参考摘要）",
          text: summary,
        });
    }
    return result;
  } finally {
    extracting--;
  }
}
