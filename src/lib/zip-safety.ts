import { Unzip, UnzipInflate } from "fflate";

/** Bound actual inflated bytes, not the attacker-controlled ZIP directory size. */
export function validateZipExpansion(
  buffer: ArrayBuffer,
  maxBytes = 128 * 1024 * 1024,
  maxEntries = 3000,
) {
  let total = 0,
    entries = 0;
  let failure: Error | null = null;
  const unzip = new Unzip((file) => {
    if (++entries > maxEntries) throw new Error("压缩包包含过多文件");
    file.ondata = (error, data) => {
      if (error) {
        failure = error;
        throw error;
      }
      total += data.byteLength;
      if (total > maxBytes) {
        file.terminate();
        throw new Error("压缩包实际展开后过大");
      }
    };
    file.start();
  });
  unzip.register(UnzipInflate);
  const input = new Uint8Array(buffer);
  // Tiny compressed steps bound transient inflation before each ondata check.
  for (let offset = 0; offset < input.length; offset += 256) {
    unzip.push(
      input.subarray(offset, Math.min(offset + 256, input.length)),
      offset + 256 >= input.length,
    );
    if (failure) throw failure;
  }
  return total;
}
