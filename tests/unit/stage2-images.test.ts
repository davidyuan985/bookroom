import { describe, it, expect } from "vitest";
import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
describe("private image analysis copies", () => {
  it("auto-orients a bounded copy while preserving original bytes", async () => {
    const mod = await import("../../src/server/image-analysis");
    expect(mod).toHaveProperty("analysisCopy");
    const dir = await mkdtemp(join(tmpdir(), "s2image-"));
    const old = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    const key = randomUUID();
    try {
      const original = await sharp({
        create: {
          width: 1600,
          height: 800,
          channels: 3,
          background: "#bc4422",
        },
      })
        .jpeg()
        .withMetadata({ orientation: 6 })
        .toBuffer();
      await writeFile(join(dir, key + ".blob"), original);
      const copy = await mod.analysisCopy(key, 1024);
      const b = Buffer.from(copy.split(",")[1], "base64");
      const meta = await sharp(b).metadata();
      expect(meta.height).toBe(1024);
      expect(meta.width).toBe(512);
      expect(b.length).toBeLessThanOrEqual(512000);
      expect(original.equals(b)).toBe(false);
    } finally {
      process.env.DATA_DIR = old;
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("samples at most three bounded PDF pages for scanned documents", async () => {
    const mod = await import("../../src/server/image-analysis");
    expect(mod).toHaveProperty("pdfAnalysisCopies");
    const dir = await mkdtemp(join(tmpdir(), "s2pdf-"));
    const previous = process.env.DATA_DIR;
    process.env.DATA_DIR = dir;
    const key = randomUUID();
    try {
      const objs = [
        "<< /Type /Catalog /Pages 2 0 R >>",
        "<< /Type /Pages /Kids [3 0 R 3 0 R 3 0 R 3 0 R] /Count 4 >>",
        "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << >> /Contents 4 0 R >>",
        "<< /Length 28 >>\nstream\n0 0 0 rg 20 20 100 100 re f\nendstream",
      ];
      let pdf = "%PDF-1.4\n";
      const offsets = [0];
      for (let i = 0; i < objs.length; i++) {
        offsets.push(Buffer.byteLength(pdf));
        pdf += i + 1 + " 0 obj\n" + objs[i] + "\nendobj\n";
      }
      const xref = Buffer.byteLength(pdf);
      pdf +=
        "xref\n0 5\n0000000000 65535 f \n" +
        offsets
          .slice(1)
          .map((n) => String(n).padStart(10, "0") + " 00000 n \n")
          .join("") +
        "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n" +
        xref +
        "\n%%EOF";
      await writeFile(join(dir, key + ".blob"), pdf);
      const result = await mod.pdfAnalysisCopies(key);
      expect(result.totalPages).toBe(4);
      expect(result.images).toHaveLength(3);
      for (const image of result.images) {
        const meta = await sharp(
          Buffer.from(image.url.split(",")[1], "base64"),
        ).metadata();
        expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1024);
      }
    } finally {
      process.env.DATA_DIR = previous;
      await rm(dir, { recursive: true, force: true });
    }
  });
});
