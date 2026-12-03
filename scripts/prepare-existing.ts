import { db } from "../src/server/db";
import { assetPath } from "../src/server/storage";
import { prepareLocalText } from "./prepare-text-lib";
import { createReadStream } from "node:fs";
import { createHash } from "node:crypto";
import { textCacheVersion } from "../src/lib/prepared-text";
import { savePreparedText } from "../src/server/prepared-text";

async function main() {
  if (
    !["--apply", "--dry-run"].includes(process.argv[2] || "--dry-run") ||
    process.argv.length > 3
  )
    throw new Error("用法：pnpm content:prepare [--dry-run | --apply]");
  const apply = process.argv.includes("--apply");
  const url = new URL(process.env.APP_URL!);
  if (
    !process.env.DATABASE_URL?.startsWith("file:") ||
    !["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)
  )
    throw new Error("此命令只用于维护者本机数据库和原文件，不得在云端执行解析");
  const assets = await db.asset.findMany({
    where: {
      complete: true,
      resource: { status: { in: ["PUBLISHED", "DRAFT"] } },
    },
    select: {
      id: true,
      format: true,
      storageKey: true,
      sha256: true,
      textCache: true,
      fileName: true,
      resource: { select: { importRecord: { select: { sha256: true } } } },
    },
  });
  let prepared = 0,
    skipped = 0,
    failed = 0;
  for (const asset of assets) {
    const cache = asset.textCache as {
      version?: number;
      chunks?: unknown[];
    } | null;
    if (cache?.version === textCacheVersion && cache.chunks?.length) {
      skipped++;
      continue;
    }
    if (!apply) {
      console.log(
        JSON.stringify({ file: asset.fileName, action: "待本地预提取" }),
      );
      continue;
    }
    try {
      const file = assetPath(asset.storageKey!, "blob");
      const hash = createHash("sha256");
      for await (const part of createReadStream(file)) hash.update(part);
      const sha256 = hash.digest("hex");
      if (sha256 !== (asset.sha256 || asset.resource.importRecord?.sha256))
        throw new Error("原文件校验不一致，跳过");
      const text = await prepareLocalText(file, asset.format, sha256);
      await savePreparedText(asset.id, text);
      prepared++;
      console.log(
        JSON.stringify({
          file: asset.fileName,
          chunks: text.chunks.length,
          truncated: text.truncated,
        }),
      );
    } catch (e) {
      failed++;
      console.error(
        JSON.stringify({ file: asset.fileName, error: (e as Error).message }),
      );
    }
  }
  console.log(
    JSON.stringify({
      mode: apply ? "apply" : "dry-run",
      prepared,
      skipped,
      failed,
    }),
  );
  if (failed) process.exitCode = 1;
}
main()
  .catch((e) => {
    console.error(e.message);
    process.exitCode = 1;
  })
  .finally(() => db.$disconnect());
