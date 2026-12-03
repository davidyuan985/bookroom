import { describe, expect, it } from "vitest";
import * as security from "../../src/server/security";
import * as storage from "../../src/server/storage-rules";
import { password } from "../../src/server/http";

describe("account and request security", () => {
  it("requires ten characters for a new password", () => {
    expect(password.safeParse("123456789").success).toBe(false);
    expect(password.safeParse("1234567890").success).toBe(true);
  });
  it("uses a fresh salt and verifies only the matching password", async () => {
    const first = await security.hashPassword("a long password");
    expect(first).not.toContain("a long password");
    expect(first).not.toBe(await security.hashPassword("a long password"));
    expect(await security.verifyPassword("a long password", first)).toBe(true);
    expect(await security.verifyPassword("another password", first)).toBe(
      false,
    );
    expect(await security.verifyPassword("a long password", "bad")).toBe(false);
  });
  it("requires the configured origin for cookie mutations", () => {
    expect(() => security.requireOrigin(null, "https://example.org")).toThrow();
    expect(() =>
      security.requireOrigin("https://elsewhere.org", "https://example.org"),
    ).toThrow();
    expect(() =>
      security.requireOrigin("https://example.org", "https://example.org/"),
    ).not.toThrow();
  });
  it("uses Beijing midnight for daily entries", () => {
    expect(security.beijingDate(new Date("2026-01-31T15:59:59Z"))).toBe(
      "2026-01-31",
    );
    expect(security.beijingDate(new Date("2026-01-31T16:00:00Z"))).toBe(
      "2026-02-01",
    );
  });
});
describe("private storage", () => {
  it("accepts single satisfiable byte ranges, including suffixes", () => {
    expect(storage.byteRange("bytes=2-5", 10)).toEqual([2, 5]);
    expect(storage.byteRange("bytes=7-", 10)).toEqual([7, 9]);
    expect(storage.byteRange("bytes=-4", 10)).toEqual([6, 9]);
    for (const invalid of [
      "bytes=10-",
      "bytes=8-7",
      "bytes=0-1,4-5",
      "bytes=-0",
    ]) {
      expect(() => storage.byteRange(invalid, 10)).toThrow();
    }
  });
  it("enforces the text-specific size limit and validates basename/format", () => {
    expect(storage.fileFormat("notes.TXT", 10485760)).toBe("txt");
    for (const name of ["notes.txt", "slides.pdf"]) {
      expect(() => storage.fileFormat(name, 209715201)).toThrow();
    }
    expect(() => storage.fileFormat("notes.txt", 10485761)).toThrow();
    expect(() => storage.fileFormat("../notes.pdf", 100)).toThrow();
    expect(() => storage.fileFormat("notes.html", 100)).toThrow();
  });
  it("accounts for concurrent reservations and preserves free space", () => {
    expect(() =>
      storage.assertCapacity(10737418230, 8, 8, 20000000000),
    ).toThrow();
    expect(() => storage.assertCapacity(0, 10, 10, 5368709139)).toThrow();
    expect(() => storage.assertCapacity(0, 10, 10, 5368709140)).not.toThrow();
  });
});
