import { readFile, stat } from "node:fs/promises";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import path from "node:path";
import { z } from "zod";

const entry = z.object({
  key: z.string().min(1).max(160),
  title: z.string().min(1).max(200),
  kind: z.enum(["COURSE", "GENERAL", "LITERATURE"]),
  file: z.string().min(1),
  author: z.string().max(120).optional(),
  description: z.string().max(5000).optional(),
  source: z.string().max(500).optional(),
  tags: z.array(z.string().max(50)).max(20).optional(),
  courseSlug: z.string().max(80).optional(),
  textFile: z.string().min(1).optional(),
  materialType: z
    .enum(["SLIDES", "NOTES", "SUMMARY", "EXAM", "EXERCISE", "LAB", "OTHER"])
    .optional(),
  term: z.string().max(100).optional(),
  teacher: z.string().max(160).optional(),
  examYear: z.number().int().min(1900).max(2200).nullable().optional(),
  examType: z.string().max(160).optional(),
  answerStatus: z.enum(["INCLUDED", "NONE", "UNKNOWN"]).optional(),
  scope: z.string().max(4000).optional(),
  usageAdvice: z.string().max(4000).optional(),
});
export type ImportEntry = z.infer<typeof entry> & {
  localPath: string;
  fileName: string;
  size: number;
  sha256: string;
};
export async function loadManifest(
  manifestPath: string,
): Promise<ImportEntry[]> {
  const file = path.resolve(manifestPath),
    manifest = z
      .object({ version: z.literal(1), items: z.array(entry).min(1).max(1000) })
      .parse(JSON.parse(await readFile(file, "utf8")));
  const keys = new Set<string>(),
    result: ImportEntry[] = [];
  for (const item of manifest.items) {
    if (keys.has(item.key)) throw new Error(`重复条目标识：${item.key}`);
    keys.add(item.key);
    if (item.kind === "COURSE" && !item.courseSlug)
      throw new Error(`${item.key}：课程资料需要 courseSlug`);
    const localPath = path.resolve(path.dirname(file), item.file),
      extension = path.extname(localPath).slice(1).toLowerCase();
    if (
      ![
        "pdf",
        "epub",
        "txt",
        "docx",
        "pptx",
        "xlsx",
        "jpg",
        "jpeg",
        "png",
        "webp",
      ].includes(extension)
    )
      throw new Error(`${item.key}：不支持的文件格式 ${extension}`);
    const info = await stat(localPath);
    if (!info.isFile() || info.size === 0)
      throw new Error(`${item.key}：需要非空文件`);
    if (
      info.size >
      (extension === "txt"
        ? 10
        : ["jpg", "jpeg", "png", "webp"].includes(extension)
          ? 20
          : 200) *
        1024 *
        1024
    )
      throw new Error(`${item.key}：文件超过大小限制`);
    if (extension === "txt") {
      const bytes = await readFile(localPath);
      try {
        new TextDecoder("utf-8", { fatal: true }).decode(bytes);
      } catch {
        throw new Error(`${item.key}：TXT 请先转换为 UTF-8 编码`);
      }
    }
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(localPath)) hash.update(chunk);
    result.push({
      ...item,
      ...(item.textFile
        ? { textFile: path.resolve(path.dirname(file), item.textFile) }
        : {}),
      localPath,
      fileName: path.basename(localPath),
      size: info.size,
      sha256: hash.digest("hex"),
    });
  }
  return result;
}
export function validateEndpoint(input: string): string {
  const url = new URL(input);
  if (
    url.username ||
    url.password ||
    url.search ||
    url.hash ||
    url.pathname !== "/"
  )
    throw new Error("IMPORT_BASE_URL 只能包含站点协议、主机和端口");
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname)
    )
  )
    throw new Error("导入令牌必须通过 HTTPS 传输（本机开发除外）");
  return url.origin;
}
export function parseImportArgs(args: string[]): {
  apply: boolean;
  publish: boolean;
  manifest: string;
} {
  let manifest = "",
    apply = false,
    publish = false,
    dry = false;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === "--manifest") manifest = args[++i] || "";
    else if (a === "--apply") apply = true;
    else if (a === "--publish") publish = true;
    else if (a === "--dry-run") dry = true;
    else throw new Error(`未知参数：${a}`);
  }
  if (!manifest) throw new Error("请指定 --manifest 路径");
  if (dry && apply) throw new Error("--dry-run 不能与 --apply 同时使用");
  if (publish && !apply) throw new Error("--publish 必须同时指定 --apply");
  return { manifest, apply, publish };
}
