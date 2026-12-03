import { Readable } from "node:stream";
export function toWebBytes(
  source: Readable,
): ReadableStream<Uint8Array<ArrayBuffer>> {
  return Readable.toWeb(source, {
    strategy: {
      highWaterMark: 65536,
      size: (chunk: Uint8Array) => chunk.byteLength,
    },
  }) as ReadableStream<Uint8Array<ArrayBuffer>>;
}
