import { fromBuffer, type Entry, type ZipFile } from "yauzl";
import type { Readable } from "node:stream";
/** Central-directory metadata is only an early rejection hint, never an inflate budget. */
export async function readArchiveText(
  bytes: Buffer,
  accept: (name: string) => boolean,
) {
  let truncated = false;
  const parts = new Map<string, string>();
  const selected: Entry[] = [];
  let archive: ZipFile;
  try {
    archive = await new Promise<ZipFile>((resolve, reject) =>
      fromBuffer(
        bytes,
        {
          lazyEntries: true,
          autoClose: false,
          validateEntrySizes: true,
          strictFileNames: true,
        },
        (error, zip) => (error || !zip ? reject(error) : resolve(zip)),
      ),
    );
  } catch {
    return { parts, truncated: true };
  }
  try {
    if (archive.entryCount > 2000) return { parts, truncated: true };
    await new Promise<void>((resolve, reject) => {
      let seen = 0;
      archive.once("error", reject);
      archive.once("end", resolve);
      archive.on("entry", (entry: Entry) => {
        seen++;
        if (seen > 2000) {
          truncated = true;
          archive.close();
          resolve();
          return;
        }
        if (entry.fileName.length > 1024) {
          truncated = true;
        } else if (accept(entry.fileName)) {
          if (selected.length < 100) selected.push(entry);
          else truncated = true;
        }
        archive.readEntry();
      });
      archive.readEntry();
    });
    let actualTotal = 0;
    selected.sort((a, b) =>
      a.fileName.localeCompare(b.fileName, undefined, { numeric: true }),
    );
    for (const entry of selected) {
      const ceiling = Math.min(2 * 1024 ** 2, 8 * 1024 ** 2 - actualTotal);
      if (
        ceiling <= 0 ||
        entry.uncompressedSize > ceiling ||
        entry.generalPurposeBitFlag & 1
      ) {
        truncated = true;
        continue;
      }
      let stream: Readable | undefined;
      try {
        stream = await new Promise<Readable>((resolve, reject) =>
          archive.openReadStream(entry, (error, value) =>
            error || !value ? reject(error) : resolve(value),
          ),
        );
        let size = 0;
        const chunks: Buffer[] = [];
        for await (const value of stream) {
          const chunk = Buffer.isBuffer(value) ? value : Buffer.from(value);
          size += chunk.length;
          actualTotal += chunk.length;
          if (size > ceiling || actualTotal > 8 * 1024 ** 2) {
            stream.destroy();
            throw new Error("Archive output limit");
          }
          chunks.push(chunk);
        }
        parts.set(
          entry.fileName,
          new TextDecoder("utf-8", { fatal: true }).decode(
            Buffer.concat(chunks),
          ),
        );
      } catch {
        truncated = true;
        stream?.destroy();
      }
    }
  } catch {
    truncated = true;
  } finally {
    archive.close();
  }
  return { parts, truncated };
}
