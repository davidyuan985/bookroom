import { db, lock, writeTransaction } from "./db";
import { fail, missing } from "./errors";
import { textCacheVersion, type PreparedText } from "../lib/prepared-text";
import type { Extracted } from "./extraction";

export async function savePreparedText(assetId: string, data: PreparedText) {
  return writeTransaction(async (tx) => {
    const asset = await tx.asset.findUnique({
      where: { id: assetId },
      include: {
        resource: { select: { importRecord: { select: { sha256: true } } } },
      },
    });
    if (!asset) missing();
    await lock(tx, 3, asset.resourceId);
    if (!asset.complete) fail(409, "请先完成原文件上传");
    const expected = asset.sha256 || asset.resource.importRecord?.sha256;
    if (!expected || expected !== data.sha256)
      fail(409, "预提取正文与原文件校验值不匹配");
    const cache = {
      version: textCacheVersion,
      source: "local",
      sourceSha256: data.sha256,
      truncated: data.truncated,
      chunks: data.chunks.map((c, i) => ({ ...c, id: `${asset.id}-${i}` })),
    };
    await tx.asset.update({
      where: { id: asset.id },
      data: {
        textCache: cache,
        ...(!asset.sha256 ? { sha256: expected } : {}),
      },
    });
    return {
      ok: true,
      chunks: cache.chunks.length,
      truncated: cache.truncated,
    };
  });
}

/** Never reads original files or starts a parser. Existing validated server caches remain usable. */
export async function preparedResourceText(
  resourceId: string,
): Promise<Extracted & { prepared: boolean }> {
  const assets = await db.asset.findMany({
    where: { resourceId, complete: true },
    orderBy: { order: "asc" },
    select: { id: true, sha256: true, textCache: true },
  });
  const result: Extracted & { prepared: boolean } = {
    chunks: [],
    truncated: false,
    prepared: false,
  };
  let remaining = 120000;
  for (const asset of assets) {
    const cache = asset.textCache as {
      version?: number;
      sourceSha256?: string;
      chunks?: Extracted["chunks"];
      truncated?: boolean;
    } | null;
    if (
      cache?.version !== textCacheVersion ||
      !Array.isArray(cache.chunks) ||
      (cache.sourceSha256 && cache.sourceSha256 !== asset.sha256)
    ) {
      result.truncated = true;
      continue;
    }
    result.prepared = true;
    result.truncated ||= Boolean(cache.truncated);
    for (const [i, c] of cache.chunks.slice(0, 120).entries()) {
      if (remaining <= 0) {
        result.truncated = true;
        break;
      }
      if (typeof c.text !== "string" || typeof c.locator !== "string") continue;
      const text = c.text.slice(0, Math.min(2000, remaining));
      remaining -= text.length;
      if (text.trim())
        result.chunks.push({
          id: `${asset.id}-${i}`,
          locator: c.locator.slice(0, 200),
          text,
        });
    }
  }
  return result;
}
