import { randomBytes, randomUUID } from "node:crypto";
import { mkdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { type Member } from "./auth";
import { db } from "./db";
import { fail, missing } from "./errors";
import { json } from "./http";
import { dataDir } from "./storage";

const safeId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const maxCheckinImageBytes = 8 * 1024 * 1024;

function checkinImagesDir(userId: string) {
  if (!safeId.test(userId)) fail(400, "无效的用户标识");
  return join(
    /*turbopackIgnore: true*/ dataDir(),
    "checkin-images",
    userId.toLowerCase(),
  );
}

export function checkinImagePath(userId: string, key: string) {
  if (!safeId.test(key)) fail(400, "无效的图片标识");
  return join(checkinImagesDir(userId), `${key.toLowerCase()}.webp`);
}

export function parseCheckinImageKeys(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.filter((v): v is string => typeof v === "string" && safeId.test(v)).slice(0, 3);
  }
  if (typeof raw !== "string" || !raw.trim()) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((v): v is string => typeof v === "string" && safeId.test(v))
      .slice(0, 3);
  } catch {
    return [];
  }
}

export async function assertUserCheckinImagesExist(
  userId: string,
  keys: string[],
) {
  for (const key of keys) {
    try {
      const info = await stat(checkinImagePath(userId, key));
      if (!info.isFile() || info.size <= 0) fail(400, "附图文件无效，请重新上传");
    } catch (error) {
      if (error instanceof Error && error.name === "HttpError") throw error;
      fail(400, "附图文件不存在或已过期，请重新上传");
    }
  }
}

export async function uploadCheckinImage(req: Request, user: Member) {
  const type = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!type.includes("multipart/form-data")) fail(415, "请使用表单上传附图");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size <= 0)
    fail(400, "请选择要上传的图片");
  if (file.size > maxCheckinImageBytes) fail(413, "单张附图不能超过 8 MB");

  let processed: Buffer;
  try {
    processed = await sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 25_000_000,
    })
      .rotate()
      .resize(1600, 1600, { fit: "inside", withoutEnlargement: true })
      .webp({ quality: 84 })
      .toBuffer();
  } catch {
    fail(400, "请上传有效的 JPG、PNG 或 WebP 图片");
  }

  const key = randomUUID();
  await mkdir(checkinImagesDir(user.id), { recursive: true, mode: 0o700 });
  const target = checkinImagePath(user.id, key);
  const tmp = `${target}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tmp, processed, { mode: 0o600 });
  await rename(tmp, target);

  return json({ key });
}

export async function serveCheckinImage(
  req: Request,
  checkinId: string,
  indexRaw: string,
  user: Member,
) {
  if (!safeId.test(checkinId)) missing();
  if (!/^\d+$/.test(indexRaw)) missing();
  const index = Number(indexRaw);
  const row = await db.checkIn.findUnique({
    where: { id: checkinId },
    select: { userId: true, visibility: true, imageKeys: true },
  });
  if (!row) missing();
  if (
    row.visibility !== "MEMBERS" &&
    row.userId !== user.id &&
    user.role !== "ADMIN"
  ) {
    fail(403, "无权查看该打卡附图");
  }
  const keys = parseCheckinImageKeys(row.imageKeys);
  const key = keys[index];
  if (!key) missing();

  let bytes: Buffer;
  try {
    bytes = await readFile(checkinImagePath(row.userId, key));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") missing();
    throw error;
  }

  return new Response(req.method === "HEAD" ? null : new Uint8Array(bytes), {
    headers: {
      "Content-Type": "image/webp",
      "Content-Length": String(bytes.byteLength),
      "Cache-Control": "private, max-age=3600",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
