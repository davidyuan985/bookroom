import { afterEach, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { prepareLocalText } from "../../scripts/prepare-text-lib";
const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});
it("extracts local TXT without a database or provider request and bounds JSON payload", async () => {
  const dir = await mkdtemp(join(tmpdir(), "local-text-"));
  dirs.push(dir);
  const file = join(dir, "note.txt");
  await writeFile(file, "农业复习。".repeat(25000));
  const result = await prepareLocalText(file, "txt", "a".repeat(64));
  expect(result.chunks[0].text).toContain("农业复习");
  expect(result.chunks.length).toBeLessThanOrEqual(60);
  expect(Buffer.byteLength(JSON.stringify(result))).toBeLessThanOrEqual(110000);
  expect(result.truncated).toBe(true);
});
it("accepts administrator-prepared UTF-8 text for image/scanned sources", async () => {
  const dir = await mkdtemp(join(tmpdir(), "local-text-"));
  dirs.push(dir);
  const file = join(dir, "ocr.txt");
  await writeFile(file, "本地识别后的实验步骤");
  const result = await prepareLocalText(
    "unused.png",
    "png",
    "b".repeat(64),
    file,
  );
  expect(result.chunks[0].text).toBe("本地识别后的实验步骤");
  expect(result.sha256).toBe("b".repeat(64));
});
