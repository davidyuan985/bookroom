import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { strToU8, zipSync } from "fflate";
import { inspectStoredAsset } from "../../src/server/security-scan";

const temps: string[] = [];

function tempFile(name: string, data: Uint8Array | string) {
  const dir = mkdtempSync(join(tmpdir(), "sec-scan-"));
  temps.push(dir);
  const file = join(dir, name);
  writeFileSync(file, typeof data === "string" ? Buffer.from(data) : data);
  return file;
}

afterEach(() => {
  while (temps.length) {
    rmSync(temps.pop()!, { recursive: true, force: true });
  }
});

describe("upload security scan", () => {
  it("accepts valid PDF and rejects fake header or /JavaScript", async () => {
    const valid = tempFile(
      "ok.pdf",
      "%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF",
    );
    await expect(
      inspectStoredAsset(valid, "pdf", 54),
    ).resolves.toBeUndefined();

    const fake = tempFile("fake.pdf", "MZ\x90\x00not a pdf");
    await expect(inspectStoredAsset(fake, "pdf", 13)).rejects.toThrow(
      /文件头与 PDF 格式不符/,
    );

    const jsPdf = tempFile(
      "js.pdf",
      "%PDF-1.7\n1 0 obj\n<< /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\nendobj",
    );
    await expect(inspectStoredAsset(jsPdf, "pdf", 82)).rejects.toThrow(
      /可疑脚本或外部启动动作/,
    );
  });

  it("accepts clean DOCX zip and rejects macro vbaProject.bin or executables", async () => {
    const cleanZip = zipSync({
      "[Content_Types].xml": strToU8("<Types/>"),
      "word/document.xml": strToU8("<w:document/>"),
    });
    const cleanFile = tempFile("ok.docx", cleanZip);
    await expect(
      inspectStoredAsset(cleanFile, "docx", cleanZip.byteLength),
    ).resolves.toBeUndefined();

    const macroZip = zipSync({
      "word/document.xml": strToU8("<w:document/>"),
      "word/vbaProject.bin": strToU8("macro"),
    });
    const macroFile = tempFile("macro.docx", macroZip);
    await expect(
      inspectStoredAsset(macroFile, "docx", macroZip.byteLength),
    ).rejects.toThrow(/宏或可执行脚本/);

    const fakeDocx = tempFile("fake.docx", "plain text");
    await expect(inspectStoredAsset(fakeDocx, "docx", 10)).rejects.toThrow(
      /文件头与 DOCX 格式不符/,
    );
  });

  it("validates MP3 headers and UTF-8 TXT", async () => {
    const okMp3 = tempFile("audio.mp3", Buffer.from("ID3\x03\x00\x00\x00\x00\x00\x00"));
    await expect(inspectStoredAsset(okMp3, "mp3", 10)).resolves.toBeUndefined();

    const badMp3 = tempFile("bad.mp3", "NOTMP3");
    await expect(inspectStoredAsset(badMp3, "mp3", 6)).rejects.toThrow(
      /MP3 音频格式不符/,
    );

    const badTxt = tempFile("bad.txt", Buffer.from([0x61, 0x00, 0x62]));
    await expect(inspectStoredAsset(badTxt, "txt", 3)).rejects.toThrow(
      /二进制字节或无效编码/,
    );
  });

  it("allows benign PPTX printerSettings .bin and PDF /RichMedia while blocking real macros/actions", async () => {
    const pptxWithPrinterBin = zipSync({
      "[Content_Types].xml": strToU8("<Types/>"),
      "ppt/slides/slide1.xml": strToU8("<p:sld/>"),
      "ppt/printerSettings/printerSettings1.bin": strToU8("printer-cfg"),
    });
    const pptxFile = tempFile("lecture.pptx", pptxWithPrinterBin);
    await expect(
      inspectStoredAsset(pptxFile, "pptx", pptxWithPrinterBin.byteLength),
    ).resolves.toBeUndefined();

    const richMediaPdf = tempFile(
      "slides.pdf",
      "%PDF-1.7\n1 0 obj\n<< /Type /Annot /Subtype /RichMedia >>\nendobj\n%%EOF",
    );
    await expect(
      inspectStoredAsset(richMediaPdf, "pdf", 69),
    ).resolves.toBeUndefined();

    const rawBytesWithSlashJs = tempFile(
      "stream.pdf",
      "%PDF-1.6\nstream\nrandom/JS/data\nendstream\n%%EOF",
    );
    await expect(
      inspectStoredAsset(rawBytesWithSlashJs, "pdf", 48),
    ).resolves.toBeUndefined();
  });

  it("validates legacy OLE2 .ppt magic header", async () => {
    const validPpt = tempFile(
      "ok.ppt",
      Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0x00]),
    );
    await expect(inspectStoredAsset(validPpt, "ppt", 9)).resolves.toBeUndefined();

    const fakePpt = tempFile("fake.ppt", "MZ\x90\x00not a ppt");
    await expect(inspectStoredAsset(fakePpt, "ppt", 13)).rejects.toThrow(
      /文件头与 PPT 格式不符/,
    );
  });
});
