import { describe, it, expect, vi } from "vitest";
import JSZip from "jszip";
import { extractBytes } from "../../src/server/extraction";
describe("bounded local document extraction", () => {
  it("extracts DOCX text and does not fetch external relationships", async () => {
    const z = new JSZip();
    z.file(
      "word/document.xml",
      '<w:document xmlns:w="w"><w:body><w:p><w:r><w:t>考试资料矩阵秩</w:t></w:r></w:p><w:hyperlink r:id="remote"><w:r><w:t>参考链接</w:t></w:r></w:hyperlink></w:body></w:document>',
    );
    z.file(
      "word/_rels/document.xml.rels",
      '<Relationships><Relationship Id="remote" Target="https://untrusted.invalid/secret" TargetMode="External"/></Relationships>',
    );
    const fetch = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("network forbidden"));
    try {
      const result = await extractBytes(
        await z.generateAsync({ type: "nodebuffer" }),
        "docx",
      );
      expect(result.chunks[0].text).toContain("考试资料矩阵秩");
      expect(fetch).not.toHaveBeenCalled();
      expect(JSON.stringify(result)).not.toContain("untrusted.invalid");
    } finally {
      fetch.mockRestore();
    }
  });
  it("caps extraction at 120k characters and 2000 per chunk", async () => {
    const result = await extractBytes(Buffer.from("中".repeat(140000)), "txt");
    expect(result.truncated).toBe(true);
    expect(result.chunks.reduce((n, c) => n + c.text.length, 0)).toBe(120000);
    expect(result.chunks.every((c) => c.text.length <= 2000)).toBe(true);
  });
  it("rejects huge expanded archive parts without inflating them", async () => {
    const z = new JSZip();
    z.file("word/document.xml", "<w:t>" + "A".repeat(9 * 1024 ** 2) + "</w:t>");
    const result = await extractBytes(
      await z.generateAsync({ type: "nodebuffer", compression: "DEFLATE" }),
      "docx",
    );
    expect(result.truncated).toBe(true);
    expect(result.chunks).toHaveLength(0);
  });
  it("extracts ordered PPTX slides and XLSX worksheet values", async () => {
    for (const format of ["pptx", "xlsx"]) {
      const z = new JSZip();
      if (format === "pptx") {
        z.file("ppt/slides/slide2.xml", "<a:t>第二页</a:t>");
        z.file("ppt/slides/slide1.xml", "<a:t>第一页</a:t>");
      } else {
        z.file(
          "xl/sharedStrings.xml",
          "<sst><si><t>张三</t></si><si><t>李四</t></si></sst>",
        );
        z.file(
          "xl/worksheets/sheet1.xml",
          '<worksheet><sheetData><row r="1"><c r="A1" t="s"><v>1</v></c><c r="B1"><v>95</v></c></row><row r="2"><c r="A2" t="s"><v>0</v></c><c r="B2"><v>60</v></c></row></sheetData></worksheet>',
        );
      }
      const result = await extractBytes(
        await z.generateAsync({ type: "nodebuffer" }),
        format,
      );
      expect(result.chunks.length).toBe(2);
      expect(result.chunks[0].text).toContain(
        format === "pptx" ? "第一页" : "A1=李四；B1=95",
      );
      if (format === "xlsx") {
        expect(result.chunks[1].text).toBe("A2=张三；B2=60");
        expect(result.chunks[0].locator).toBe("工作表 1 · 第 1 行");
      }
    }
  });
  it("stops a forged ZIP that advertises a tiny entry before unbounded inflation", async () => {
    const zip = new JSZip();
    zip.file(
      "word/document.xml",
      "<w:t>" + "Z".repeat(10 * 1024 ** 2) + "</w:t>",
    );
    const bytes = await zip.generateAsync({
      type: "nodebuffer",
      compression: "DEFLATE",
    });
    for (let at = 0; at < bytes.length - 4; at++) {
      const sig = bytes.readUInt32LE(at);
      if (sig === 0x04034b50) bytes.writeUInt32LE(1, at + 22);
      if (sig === 0x02014b50) bytes.writeUInt32LE(1, at + 24);
    }
    const result = await extractBytes(bytes, "docx");
    expect(result.chunks).toHaveLength(0);
    expect(result.truncated).toBe(true);
  });
});
