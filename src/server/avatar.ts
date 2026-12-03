import { randomBytes } from "node:crypto";
import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { userFields, type Member } from "./auth";
import { db } from "./db";
import { fail, missing } from "./errors";
import { json } from "./http";
import { dataDir } from "./storage";

const safeId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i;
const maxAvatarBytes = 5 * 1024 * 1024;

function avatarsDir() {
  return join(/*turbopackIgnore: true*/ dataDir(), "avatars");
}

function avatarPath(userId: string) {
  if (!safeId.test(userId)) fail(400, "无效的用户标识");
  return join(/*turbopackIgnore: true*/ avatarsDir(), `${userId.toLowerCase()}.webp`);
}

export async function uploadAvatar(req: Request, user: Member) {
  const type = req.headers.get("content-type")?.toLowerCase() ?? "";
  if (!type.includes("multipart/form-data")) fail(415, "请使用表单上传头像");
  const form = await req.formData();
  const file = form.get("file");
  if (!(file instanceof File) || file.size <= 0)
    fail(400, "请选择要上传的头像图片");
  if (file.size > maxAvatarBytes) fail(413, "头像图片不能超过 5 MB");

  let processed: Buffer;
  try {
    processed = await sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 25_000_000,
    })
      .rotate()
      .resize(256, 256, { fit: "cover" })
      .webp({ quality: 86 })
      .toBuffer();
  } catch {
    fail(400, "请上传有效的 JPG、PNG 或 WebP 图片");
  }

  await mkdir(avatarsDir(), { recursive: true, mode: 0o700 });
  const target = avatarPath(user.id);
  const tmp = `${target}.${randomBytes(6).toString("hex")}.tmp`;
  await writeFile(tmp, processed, { mode: 0o600 });
  await rename(tmp, target);

  const updated = await db.user.update({
    where: { id: user.id },
    data: { avatarUpdatedAt: new Date() },
    select: userFields,
  });
  return json({ user: updated });
}

export async function removeAvatar(user: Member) {
  await rm(avatarPath(user.id), { force: true });
  const updated = await db.user.update({
    where: { id: user.id },
    data: { avatarUpdatedAt: null },
    select: userFields,
  });
  return json({ user: updated });
}

export async function serveAvatar(req: Request, userId: string) {
  let bytes: Buffer;
  try {
    bytes = await readFile(avatarPath(userId));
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
