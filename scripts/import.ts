import { createReadStream, existsSync } from "node:fs";
import { loadManifest, validateEndpoint, parseImportArgs } from "./import-lib";
import { prepareLocalText } from "./prepare-text-lib";
import path from "node:path";
if (existsSync(".env")) process.loadEnvFile(".env");
type Result = { id: string; status: string; resourceId: string };
async function main() {
  const args = parseImportArgs(process.argv.slice(2)),
    entries = await loadManifest(args.manifest);
  console.log(
    JSON.stringify(
      {
        mode: args.apply ? "apply" : "dry-run",
        items: entries.map((e) => ({
          key: e.key,
          title: e.title,
          size: e.size,
          sha256: e.sha256,
        })),
      },
      null,
      2,
    ),
  );
  if (!args.apply) {
    console.log(
      "预检查通过；未发送任何网络请求。使用 --apply 导入，添加 --publish 发布。",
    );
    return;
  }
  const base = validateEndpoint(
      process.env.IMPORT_BASE_URL || process.env.APP_URL || "",
    ),
    token = process.env.BOOKROOM_IMPORT_TOKEN;
  if (!token)
    throw new Error("请在环境变量 BOOKROOM_IMPORT_TOKEN 中提供导入令牌");
  async function request(
    route: string,
    method: string,
    body: () => BodyInit | undefined,
    streamSize?: number,
  ): Promise<Result> {
    let last: unknown;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const response = await fetch(`${base}/api${route}`, {
          method,
          redirect: "error",
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type":
              streamSize === undefined
                ? "application/json"
                : "application/octet-stream",
            ...(streamSize === undefined
              ? {}
              : { "Content-Length": String(streamSize) }),
          },
          body: body(),
          duplex: "half",
        } as RequestInit & { duplex: string });
        const result = await response
          .json()
          .catch(() => ({ error: `HTTP ${response.status}` }));
        if (response.ok) return result;
        const error = new Error(
          String(result.error || `HTTP ${response.status}`),
        );
        if (response.status < 500)
          throw Object.assign(error, { terminal: true });
        throw error;
      } catch (error) {
        last = error;
        if ((error as { terminal?: boolean }).terminal) throw error;
        if (attempt < 2)
          await new Promise((r) => setTimeout(r, 300 * (attempt + 1)));
      }
    }
    throw last;
  }
  let failures = 0;
  for (const e of entries) {
    try {
      const { file, localPath, textFile, ...metadata } = e;
      void file;
      let record = await request("/imports", "POST", () =>
        JSON.stringify(metadata),
      );
      if (record.status === "PENDING")
        record = await request(
          `/imports/${record.id}/file`,
          "PUT",
          () => createReadStream(localPath) as unknown as BodyInit,
          e.size,
        );
      const prepared = await prepareLocalText(
        localPath,
        path.extname(localPath).slice(1).toLowerCase(),
        e.sha256,
        textFile,
      );
      await request(`/imports/${record.id}/text`, "PUT", () =>
        JSON.stringify(prepared),
      );
      if (args.publish)
        record = await request(`/imports/${record.id}/publish`, "POST", () =>
          JSON.stringify({}),
        );
      console.log(
        JSON.stringify({
          key: e.key,
          status: record.status,
          resourceId: record.resourceId,
          preparedChunks: prepared.chunks.length,
          textTruncated: prepared.truncated,
        }),
      );
    } catch (error) {
      failures++;
      console.error(
        JSON.stringify({
          key: e.key,
          error: String((error as Error).message)
            .split(token)
            .join("[redacted]"),
        }),
      );
    }
  }
  if (failures) {
    console.error(`${failures} 条导入失败。修复后可安全重跑同一清单。`);
    process.exitCode = 1;
  }
}
main().catch((error) => {
  const token = process.env.BOOKROOM_IMPORT_TOKEN;
  const message = (error as Error).message;
  console.error(token ? message.split(token).join("[redacted]") : message);
  process.exitCode = 1;
});
