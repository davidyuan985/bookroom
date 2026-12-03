import { expect, it } from "vitest";
import { BoundedQueue } from "../../src/server/write-queue";
it("serializes work, rejects overflow and releases after failures", async () => {
  const queue = new BoundedQueue(1);
  let release!: () => void;
  const events: string[] = [];
  const first = queue.run(async () => {
    events.push("first");
    await new Promise<void>((r) => (release = r));
    throw new Error("rollback");
  });
  await Promise.resolve();
  const second = queue.run(async () => events.push("second"));
  await expect(
    queue.run(async () => events.push("overflow")),
  ).rejects.toMatchObject({ status: 503 });
  expect(events).toEqual(["first"]);
  release();
  await expect(first).rejects.toThrow("rollback");
  await second;
  expect(events).toEqual(["first", "second"]);
  await queue.run(async () => events.push("third"));
  expect(events.at(-1)).toBe("third");
});
