import { createHash, randomBytes, scrypt, timingSafeEqual } from "node:crypto";
import { fail } from "./errors";

export function token() {
  return randomBytes(32).toString("base64url");
}
export function digest(value: string) {
  return createHash("sha256").update(value).digest("hex");
}
function derive(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 32768, r: 8, p: 2, maxmem: 64 * 1024 * 1024 },
      (error, hash) => {
        if (error) reject(error);
        else resolve(hash);
      },
    );
  });
}
export async function hashPassword(password: string) {
  const salt = randomBytes(16);
  const hash = await derive(password, salt);
  return ["s2", salt.toString("hex"), hash.toString("hex")].join("$");
}
export async function verifyPassword(password: string, hash: string) {
  const [version, salt, expected] = hash.split("$");
  if (
    version !== "s2" ||
    !/^[a-f0-9]{32}$/.test(salt) ||
    !/^[a-f0-9]{128}$/.test(expected)
  )
    return false;
  return timingSafeEqual(
    await derive(password, Buffer.from(salt, "hex")),
    Buffer.from(expected, "hex"),
  );
}
export function requireOrigin(origin: string | null, appUrl: string) {
  if (origin !== new URL(appUrl).origin) fail(403, "请求来源无效");
}
export function beijingDate(at = new Date()) {
  return new Date(at.valueOf() + 8 * 3600000).toISOString().slice(0, 10);
}
