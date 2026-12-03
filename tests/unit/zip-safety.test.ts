import { describe, it, expect } from "vitest";
import JSZip from "jszip";
import { validateZipExpansion } from "../../src/lib/zip-safety";
describe("actual ZIP expansion bounds", () => {
  it("accepts a bounded document archive", async () => {
    const zip = new JSZip();
    zip.file("word/document.xml", "<document>hello</document>");
    const input = await zip.generateAsync({
      type: "arraybuffer",
      compression: "DEFLATE",
    });
    expect(validateZipExpansion(input, 1024, 10)).toBeGreaterThan(0);
  });
  it("rejects actual expanded bytes beyond the configured limit", async () => {
    const zip = new JSZip();
    zip.file("large.txt", "x".repeat(40000));
    const input = await zip.generateAsync({
      type: "arraybuffer",
      compression: "DEFLATE",
    });
    expect(() => validateZipExpansion(input, 8192, 10)).toThrow(/过大/);
  });
  it("rejects too many entries even when all are tiny", async () => {
    const zip = new JSZip();
    for (let i = 0; i < 8; i++) zip.file(`${i}.txt`, "a");
    const input = await zip.generateAsync({ type: "arraybuffer" });
    expect(() => validateZipExpansion(input, 8192, 4)).toThrow(/过多/);
  });
});
