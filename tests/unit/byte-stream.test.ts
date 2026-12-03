import { expect, it } from "vitest";
import { Readable } from "node:stream";
import { toWebBytes } from "../../src/server/byte-stream";
it("does not eagerly buffer a complete download and closes its source on cancellation", async () => {
  let produced = 0;
  const source = Readable.from(
    (async function* () {
      for (let i = 0; i < 64; i++) {
        produced++;
        yield Buffer.alloc(65536);
      }
    })(),
    { highWaterMark: 65536, objectMode: false },
  );
  const web = toWebBytes(source);
  await new Promise((r) => setTimeout(r, 40));
  expect(produced).toBeLessThan(6);
  await web.cancel();
  expect(source.destroyed).toBe(true);
});
