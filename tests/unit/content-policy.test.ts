import { afterEach, expect, it } from "vitest";
import { contentPolicy } from "../../src/server/content-policy";
import { preparedTextSchema } from "../../src/lib/prepared-text";
const previous = process.env.CONTENT_PROCESSING_MODE;
const prevMember = process.env.ENABLE_MEMBER_UPLOADS;
const prevLight = process.env.ENABLE_LIGHT_ARRANGE;
afterEach(() => {
  if (previous === undefined) delete process.env.CONTENT_PROCESSING_MODE;
  else process.env.CONTENT_PROCESSING_MODE = previous;
  if (prevMember === undefined) delete process.env.ENABLE_MEMBER_UPLOADS;
  else process.env.ENABLE_MEMBER_UPLOADS = prevMember;
  if (prevLight === undefined) delete process.env.ENABLE_LIGHT_ARRANGE;
  else process.env.ENABLE_LIGHT_ARRANGE = prevLight;
});
it("defaults to local maintenance, including unknown configurations", () => {
  delete process.env.CONTENT_PROCESSING_MODE;
  delete process.env.ENABLE_MEMBER_UPLOADS;
  delete process.env.ENABLE_LIGHT_ARRANGE;
  expect(contentPolicy()).toMatchObject({
    mode: "local",
    memberUploads: false,
    cloudProcessing: false,
    lightArrange: false,
  });
  process.env.ENABLE_MEMBER_UPLOADS = "1";
  process.env.ENABLE_LIGHT_ARRANGE = "1";
  expect(contentPolicy()).toMatchObject({
    mode: "local",
    memberUploads: true,
    cloudProcessing: false,
    lightArrange: true,
  });
  delete process.env.ENABLE_MEMBER_UPLOADS;
  delete process.env.ENABLE_LIGHT_ARRANGE;
  process.env.CONTENT_PROCESSING_MODE = "typo";
  expect(contentPolicy().cloudProcessing).toBe(false);
  process.env.CONTENT_PROCESSING_MODE = "cloud";
  expect(contentPolicy().cloudProcessing).toBe(true);
});
it("accepts bounded prepared evidence and rejects malformed or oversized input", () => {
  const input = {
    sha256: "a".repeat(64),
    chunks: [{ locator: "第 1 页", text: "正文" }],
    truncated: false,
  };
  expect(preparedTextSchema.parse(input).chunks).toHaveLength(1);
  expect(() =>
    preparedTextSchema.parse({ ...input, sha256: "wrong" }),
  ).toThrow();
  expect(() =>
    preparedTextSchema.parse({
      ...input,
      chunks: [{ locator: "正文", text: "x".repeat(2001) }],
    }),
  ).toThrow();
  expect(() =>
    preparedTextSchema.parse({
      ...input,
      chunks: Array.from({ length: 61 }, () => input.chunks[0]),
    }),
  ).toThrow();
});
