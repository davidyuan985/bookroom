import { fail, HttpError } from "./errors";

export function gib(name: string, fallback: number) {
  const raw = process.env[name]?.trim();
  if (!raw) return fallback * 1024 ** 3;
  const v = Number(raw);
  if (!Number.isFinite(v) || v <= 0 || v > 1024)
    throw new Error(name + " must be a positive GiB number");
  return Math.floor(v * 1024 ** 3);
}
export const quotaBytes = gib("STORAGE_QUOTA_GIB", 10);
export const freeFloor = gib("STORAGE_FREE_FLOOR_GIB", 5);
const formats = [
  "pdf",
  "epub",
  "txt",
  "docx",
  "ppt",
  "pptx",
  "xlsx",
  "mp3",
  "jpg",
  "png",
  "webp",
] as const;
export function fileFormat(name: string, size: number) {
  if (name.length > 255 || /[\\/\x00-\x1f\x7f]/.test(name))
    fail(400, "文件名无效");
  const match = /^.+\.([a-z0-9]+)$/i.exec(name);
  const format = formats.find(
    (f) =>
      f ===
      (match?.[1].toLowerCase() === "jpeg" ? "jpg" : match?.[1].toLowerCase()),
  );
  if (!format) fail(400, "不支持此文件格式");
  if (!Number.isSafeInteger(size) || size <= 0) fail(400, "文件大小无效");
  if (
    size >
    (format === "txt"
      ? 10
      : ["jpg", "png", "webp"].includes(format)
        ? 20
        : 200) *
      1024 ** 2
  )
    fail(413, "文件超出大小限制");
  return format;
}
export function assertCapacity(
  used: number,
  reserved: number,
  size: number,
  free: number,
) {
  if (
    used + reserved + size > quotaBytes ||
    free - reserved - size < freeFloor
  ) {
    fail(507, "可用存储空间不足");
  }
}
export function byteRange(value: string, size: number): [number, number] {
  const match = /^bytes=(\d*)-(\d*)$/.exec(value);
  const invalid = () => {
    throw new HttpError(416, "无效字节范围", {
      "Content-Range": "bytes */" + size,
    });
  };
  if (!match || (!match[1] && !match[2])) return invalid();
  const start = match[1]
    ? Number(match[1])
    : Math.max(0, size - Number(match[2]));
  const end =
    match[1] && match[2] ? Math.min(Number(match[2]), size - 1) : size - 1;
  if (!Number.isSafeInteger(start) || start >= size || end < start)
    return invalid();
  return [start, end];
}
