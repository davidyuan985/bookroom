import { readFile, stat } from "node:fs/promises";
import { extractBytes } from "../src/server/extraction";
import {
  preparedTextSchema,
  type PreparedText,
} from "../src/lib/prepared-text";

/** Runs on the maintainer's machine only. No model call, no database query. */
export async function prepareLocalText(
  file: string,
  format: string,
  sha256: string,
  textFile?: string,
): Promise<PreparedText> {
  let result: {
    chunks: { locator: string; text: string }[];
    truncated: boolean;
  } = { chunks: [], truncated: true };
  const input = textFile || file;
  if ((await stat(input)).size <= 32 * 1024 ** 2) {
    try {
      result = await extractBytes(
        await readFile(input),
        textFile ? "txt" : format,
        "local",
      );
    } catch {
      result = { chunks: [], truncated: true };
    }
  }
  const prepared: PreparedText = {
    sha256,
    truncated: result.truncated || result.chunks.length > 60,
    chunks: result.chunks
      .slice(0, 60)
      .map((c) => ({ locator: c.locator.slice(0, 200), text: c.text })),
  };
  while (Buffer.byteLength(JSON.stringify(prepared)) > 110000) {
    prepared.chunks.pop();
    prepared.truncated = true;
  }
  return preparedTextSchema.parse(prepared);
}
