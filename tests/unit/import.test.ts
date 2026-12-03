import { afterEach, describe, it, expect } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import {
  loadManifest,
  validateEndpoint,
  parseImportArgs,
} from "../../scripts/import-lib";
const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(
    dirs.splice(0).map((d) => rm(d, { recursive: true, force: true })),
  );
});
async function fixture(items: unknown[]) {
  const dir = await mkdtemp(path.join(tmpdir(), "bookroom-import-"));
  dirs.push(dir);
  await writeFile(path.join(dir, "note.txt"), "同学之间，分享所知。", "utf8");
  const file = path.join(dir, "manifest.json");
  await writeFile(file, JSON.stringify({ version: 1, items }));
  return { file, dir };
}
const item = {
  key: "note-1",
  title: "学习笔记",
  kind: "GENERAL",
  file: "note.txt",
};
describe("agent manifest validation", () => {
  it("resolves relative files and calculates byte size and SHA256", async () => {
    const { file, dir } = await fixture([item]);
    const entries = await loadManifest(file);
    expect(entries[0].localPath).toBe(path.join(dir, "note.txt"));
    expect(entries[0].sha256).toMatch(/^[a-f0-9]{64}$/);
    expect(entries[0].size).toBe(Buffer.byteLength("同学之间，分享所知。"));
  });
  it("rejects duplicate stable keys before any HTTP request", async () => {
    const { file } = await fixture([item, item]);
    await expect(loadManifest(file)).rejects.toThrow(/重复|duplicate/i);
  });
  it("requires a course for course material", async () => {
    const { file } = await fixture([{ ...item, kind: "COURSE" }]);
    await expect(loadManifest(file)).rejects.toThrow(/courseSlug|课程/);
  });
  it("rejects unsupported files", async () => {
    const { file, dir } = await fixture([{ ...item, file: "script.html" }]);
    await writeFile(path.join(dir, "script.html"), "<script>oops</script>");
    await expect(loadManifest(file)).rejects.toThrow(/格式|支持/);
  });
  it("keeps local OCR paths and maintenance metadata for an image source", async () => {
    const { file, dir } = await fixture([
      {
        ...item,
        file: "scan.png",
        textFile: "ocr.txt",
        materialType: "EXAM",
        answerStatus: "UNKNOWN",
      },
    ]);
    await writeFile(path.join(dir, "scan.png"), Buffer.from([137, 80, 78, 71]));
    await writeFile(path.join(dir, "ocr.txt"), "本地识别正文");
    const entries = await loadManifest(file);
    expect(entries[0].textFile).toBe(path.join(dir, "ocr.txt"));
    expect(entries[0].materialType).toBe("EXAM");
  });
  it("rejects remote plain HTTP to keep bearer tokens private", () => {
    expect(() => validateEndpoint("http://example.com")).toThrow(/HTTPS/);
    expect(validateEndpoint("http://127.0.0.1:3000/")).toBe(
      "http://127.0.0.1:3000",
    );
  });
  it("does not upload unless explicitly applied", () => {
    expect(parseImportArgs(["--manifest", "a.json"]).apply).toBe(false);
    expect(() =>
      parseImportArgs(["--manifest", "a.json", "--publish"]),
    ).toThrow(/apply/);
    expect(
      parseImportArgs(["--manifest", "a.json", "--apply", "--publish"]).publish,
    ).toBe(true);
  });
});
