import { describe, it, expect } from "vitest";
import { fileFormat, gib } from "../../src/server/storage-rules";
describe("stage 2 image limits", () => {
  it("accepts album image extensions but keeps the image byte ceiling", () => {
    expect(fileFormat("page.JPG", 1024)).toBe("jpg");
    expect(fileFormat("page.jpeg", 1024)).toBe("jpg");
    expect(() => fileFormat("page.png", 21 * 1024 ** 2)).toThrow();
    expect(() => fileFormat("../page.png", 12)).toThrow();
  });
});
describe("configurable storage bounds", () => {
  it("parses GiB env overrides and rejects invalid values", () => {
    const key = "BOOKROOM_TEST_STORAGE_GIB";
    try {
      delete process.env[key];
      expect(gib(key, 10)).toBe(10 * 1024 ** 3);
      process.env[key] = "  6 ";
      expect(gib(key, 10)).toBe(6 * 1024 ** 3);
      process.env[key] = "1.5";
      expect(gib(key, 10)).toBe(Math.floor(1.5 * 1024 ** 3));
      for (const bad of ["0", "-2", "abc", "2048"]) {
        process.env[key] = bad;
        expect(() => gib(key, 10)).toThrow();
      }
    } finally {
      delete process.env[key];
    }
  });
});
