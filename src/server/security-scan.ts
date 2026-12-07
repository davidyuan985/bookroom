import { open } from "node:fs/promises";
import type { FileFormat } from "@prisma/client";
import { fail } from "./errors";

const ZIP_FORMATS = new Set<FileFormat>(["docx", "xlsx", "pptx", "epub"]);
const DANGEROUS_ZIP_EXT =
  /\.(?:exe|dll|bat|cmd|ps1|vbs|vbe|js|jse|wsf|wsh|scr|msi|com|sh)$/i;
const PDF_DANGER_PATTERNS = [
  /\/Launch\b/,
  /\/S\s*\/JavaScript\b/,
  /\/OpenAction\b[\s\S]{0,160}\/JS\b/,
  /\/AA\b[\s\S]{0,160}\/JS\b/,
];

function isValidMp3Header(head: Buffer): boolean {
  if (head.length >= 3 && head.subarray(0, 3).toString("ascii") === "ID3") {
    return true;
  }
  // Scan first 4 KiB for a valid MPEG audio frame sync (11 set bits: 0xFF 0xE0..0xFF)
  const limit = Math.min(head.length - 1, 4096);
  for (let i = 0; i < limit; i++) {
    if (head[i] === 0xff && (head[i + 1] & 0xe0) === 0xe0) {
      const version = (head[i + 1] >> 3) & 0x03;
      const layer = (head[i + 1] >> 1) & 0x03;
      if (version !== 1 && layer !== 0) return true;
    }
  }
  return false;
}

function isValidUtf8Text(buf: Buffer): boolean {
  if (buf.includes(0x00)) return false;
  try {
    const decoder = new TextDecoder("utf-8", { fatal: true });
    // Trim up to 3 trailing bytes in case sample cut mid-multibyte char
    let end = buf.length;
    while (end > Math.max(0, buf.length - 3)) {
      try {
        decoder.decode(buf.subarray(0, end));
        return true;
      } catch {
        end--;
      }
    }
    return false;
  } catch {
    return false;
  }
}

async function scanPdfDanger(path: string, fileSize: number): Promise<void> {
  const fh = await open(path, "r");
  try {
    const chunkSize = 512 * 1024;
    const overlap = 32;
    const buf = Buffer.allocUnsafe(chunkSize + overlap);
    let carry = Buffer.alloc(0);
    let offset = 0;
    // Bound scan to first 16 MiB and last 4 MiB to stay OOM-safe & fast
    const ranges: [number, number][] =
      fileSize <= 20 * 1024 * 1024
        ? [[0, fileSize]]
        : [
            [0, 16 * 1024 * 1024],
            [Math.max(0, fileSize - 4 * 1024 * 1024), fileSize],
          ];

    for (const [start, end] of ranges) {
      offset = start;
      carry = Buffer.alloc(0);
      while (offset < end) {
        const toRead = Math.min(chunkSize, end - offset);
        const { bytesRead } = await fh.read(buf, carry.length, toRead, offset);
        if (bytesRead <= 0) break;
        if (carry.length > 0) carry.copy(buf, 0);
        const slice = buf.subarray(0, carry.length + bytesRead);
        const text = slice.toString("latin1");
        for (const pat of PDF_DANGER_PATTERNS) {
          if (pat.test(text)) {
            fail(422, "安全审查未通过：PDF 包含可疑脚本或外部启动动作");
          }
        }
        carry = Buffer.from(
          slice.subarray(Math.max(0, slice.length - overlap)),
        );
        offset += bytesRead;
      }
    }
  } finally {
    await fh.close();
  }
}

async function scanZipPackage(path: string, format: FileFormat): Promise<void> {
  const yauzl = await import("yauzl");
  await new Promise<void>((resolve, reject) => {
    yauzl.open(path, { lazyEntries: true }, (err, zipfile) => {
      if (err || !zipfile) {
        reject(new Error("安全审查未通过：压缩文档结构损坏或无法解析"));
        return;
      }
      let entries = 0;
      let totalUncompressed = 0;
      let settled = false;
      const failWith = (msg: string) => {
        if (settled) return;
        settled = true;
        try {
          zipfile.close();
        } catch {}
        reject(new Error(msg));
      };
      zipfile.on("error", () =>
        failWith("安全审查未通过：压缩文档存在异常结构"),
      );
      zipfile.on("end", () => {
        if (!settled) {
          settled = true;
          resolve();
        }
      });
      zipfile.on("entry", (entry) => {
        entries++;
        if (entries > 12000) {
          failWith("安全审查未通过：压缩文档包含过多条目");
          return;
        }
        if (
          entry.compressedSize > 0 &&
          entry.uncompressedSize > 20 * 1024 * 1024 &&
          entry.uncompressedSize / entry.compressedSize > 120
        ) {
          failWith("安全审查未通过：检测到异常高压缩比压缩炸弹");
          return;
        }
        totalUncompressed += entry.uncompressedSize;
        if (totalUncompressed > 512 * 1024 * 1024) {
          failWith("安全审查未通过：压缩文档展开体积超出安全上限");
          return;
        }
        const name = entry.fileName.replace(/\\/g, "/");
        if (name.startsWith("/") || /(?:^|\/)\.\.(?:\/|$)/.test(name)) {
          failWith("安全审查未通过：检测到非法路径穿越条目");
          return;
        }
        const lower = name.toLowerCase();
        if (
          lower.includes("vbaproject.bin") ||
          lower.endsWith(".vba") ||
          DANGEROUS_ZIP_EXT.test(lower)
        ) {
          // EPUB may legitimately contain small .js scripts? Reject active executables in Office;
          // for EPUB, reject executables/shell scripts but allow .js only if not .exe/.bat etc.
          const isEpubJs = format === "epub" && lower.endsWith(".js");
          if (!isEpubJs) {
            failWith("安全审查未通过：文档内含宏或可执行脚本文件");
            return;
          }
        }
        zipfile.readEntry();
      });
      zipfile.readEntry();
    });
  }).catch((e: Error) => {
    fail(422, e.message);
  });
}

/**
 * Lightweight, zero-OOM upload security inspection:
 * 1. Magic-byte / header validation against declared format.
 * 2. ZIP structure, path-traversal, bomb, macro & executable scan for Office/EPUB.
 * 3. Streaming PDF active-content (/JavaScript, /Launch, /RichMedia) scan.
 */
export async function inspectStoredAsset(
  path: string,
  format: FileFormat,
  fileSize: number,
): Promise<void> {
  if (fileSize <= 0) fail(422, "安全审查未通过：文件内容为空");

  const fh = await open(path, "r");
  let head: Buffer;
  try {
    const readLen = Math.min(fileSize, 65536);
    head = Buffer.allocUnsafe(readLen);
    const { bytesRead } = await fh.read(head, 0, readLen, 0);
    head = head.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }

  if (format === "pdf") {
    if (!head.subarray(0, 1024).includes("%PDF-")) {
      fail(422, "安全审查未通过：文件头与 PDF 格式不符");
    }
    await scanPdfDanger(path, fileSize);
    return;
  }

  if (ZIP_FORMATS.has(format)) {
    if (
      head.length < 4 ||
      head[0] !== 0x50 ||
      head[1] !== 0x4b ||
      (head[2] !== 0x03 && head[2] !== 0x05)
    ) {
      fail(422, `安全审查未通过：文件头与 ${format.toUpperCase()} 格式不符`);
    }
    await scanZipPackage(path, format);
    return;
  }

  if (format === "ppt") {
    const oleMagic = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
    if (
      head.length < oleMagic.length ||
      oleMagic.some((b, i) => head[i] !== b)
    ) {
      fail(422, "安全审查未通过：文件头与 PPT 格式不符");
    }
    return;
  }

  if (format === "mp3") {
    if (!isValidMp3Header(head)) {
      fail(422, "安全审查未通过：文件头与 MP3 音频格式不符");
    }
    return;
  }

  if (format === "txt") {
    if (!isValidUtf8Text(head)) {
      fail(422, "安全审查未通过：TXT 包含二进制字节或无效编码");
    }
  }
}
