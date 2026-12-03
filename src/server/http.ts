import { z } from "zod";
import { fail } from "./errors";

export const id = z.uuid().toLowerCase();
export const textField = (max: number) => z.string().trim().min(1).max(max);
export const optionalText = (max: number) => z.string().trim().max(max);
export const username = z
  .string()
  .trim()
  .toLowerCase()
  .regex(
    /^[\p{L}\p{N}._@-]{2,32}$/u,
    "用户名需为 2–32 位中英文、数字或 ._@-（不含空格）",
  );
export const password = z.string().min(10, "密码至少需要 10 个字符").max(128);
export const tags = z
  .array(textField(50))
  .max(20)
  .transform((list) => [...new Set(list)]);
export const dateField = z.iso.date();
export function appUrl() {
  if (!process.env.APP_URL) throw new Error("APP_URL is required");
  return process.env.APP_URL;
}
export function limit(url: URL) {
  return Math.min(
    50,
    z.coerce
      .number()
      .int()
      .min(1)
      .parse(url.searchParams.get("limit") ?? 20),
  );
}
export function json(data: unknown, headers?: HeadersInit) {
  const h = new Headers(headers);
  h.set("Cache-Control", "private, no-store");
  h.set("X-Content-Type-Options", "nosniff");
  return Response.json(data, { headers: h });
}
export async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  if (
    req.headers.get("content-type")?.split(";")[0].trim().toLowerCase() !==
    "application/json"
  )
    fail(415, "需要 JSON 请求");
  const reader = req.body?.getReader();
  if (!reader) fail(400, "请求内容为空");
  const chunks: Uint8Array[] = [];
  let size = 0;
  try {
    while (true) {
      const part = await reader.read();
      if (part.done) break;
      size += part.value.byteLength;
      if (size > 131072) {
        await reader.cancel();
        fail(413, "请求内容过大");
      }
      chunks.push(part.value);
    }
  } finally {
    reader.releaseLock();
  }
  let data: unknown;
  try {
    data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    fail(400, "JSON 格式无效");
  }
  return schema.parse(data);
}
