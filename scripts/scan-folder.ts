import { existsSync, createReadStream } from "node:fs";
import { lstat, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import JSZip from "jszip";
import { validateZipExpansion } from "../src/lib/zip-safety";
import { validateEndpoint } from "./import-lib";
import { prepareLocalText } from "./prepare-text-lib";
if (existsSync(".env")) process.loadEnvFile(".env");
const supported = /\.(pdf|epub|txt|docx|pptx|xlsx|jpe?g|png|webp)$/i,
  images = /\.(jpe?g|png|webp)$/i;
type Entry = {
  localPath: string;
  fileName: string;
  size: number;
  sha256: string;
};
function stableUUID(text: string) {
  const h = createHash("sha256").update(text).digest("hex");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-8${h.slice(17, 20)}-${h.slice(20, 32)}`;
}
async function main() {
  let directory = "",
    apply = false,
    course = "";
  const args = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--dir") directory = args[++i] || "";
    else if (args[i] === "--apply") apply = true;
    else if (args[i] === "--course") course = args[++i] || "";
    else if (args[i] !== "--dry-run")
      throw new Error(
        "用法：pnpm content:scan --dir 目录 [--course 科目标识] [--dry-run | --apply]",
      );
  }
  if (!directory) throw new Error("请指定 --dir");
  const root = path.resolve(directory);
  const gathered: string[] = [];
  const skipped: string[] = [];
  let seen = 0;
  async function scan(folder: string, depth = 0) {
    if (depth > 12) throw new Error("目录嵌套过深");
    for (const item of await readdir(folder, { withFileTypes: true })) {
      if (++seen > 4000)
        throw new Error("一次最多扫描 4000 个目录项，请缩小目录范围");
      if (item.name.startsWith(".") || item.name === "__MACOSX") continue;
      const file = path.join(folder, item.name);
      if (item.isSymbolicLink()) continue;
      if (item.isDirectory()) {
        await scan(file, depth + 1);
        continue;
      }
      if (!item.isFile()) continue;
      const st = await lstat(file);
      if (Date.now() - st.mtimeMs < 5000) {
        skipped.push(`${item.name}：可能仍在下载`);
        continue;
      }
      if (/\.zip$/i.test(item.name)) {
        if (st.size > 200 * 1024 * 1024)
          throw new Error("ZIP 超过 200MiB，请在本地解包后选择目录");
        const bytes = await readFile(file),
          hash = createHash("sha256").update(bytes).digest("hex");
        validateZipExpansion(
          bytes.buffer.slice(
            bytes.byteOffset,
            bytes.byteOffset + bytes.byteLength,
          ),
          500 * 1024 * 1024,
          2000,
        );
        const zip = await JSZip.loadAsync(bytes, {
          decodeFileName: (b) => {
            try {
              return new TextDecoder("utf8", { fatal: true }).decode(
                Uint8Array.from(b as unknown as number[]),
              );
            } catch {
              return new TextDecoder("gb18030").decode(
                Uint8Array.from(b as unknown as number[]),
              );
            }
          },
        });
        let total = 0;
        const entries = Object.values(zip.files);
        if (entries.length > 2000) throw new Error("压缩包文件数量过多");
        const dest = path.resolve(".local/folder-import", hash);
        for (const f of entries) {
          const name = (
            (f as unknown as { unsafeOriginalName?: string })
              .unsafeOriginalName || f.name
          ).replaceAll("\\", "/");
          if (
            name.startsWith("/") ||
            /^[a-z]:/i.test(name) ||
            name.split("/").includes("..")
          )
            throw new Error("压缩包包含越界路径");
          const size =
            (f as unknown as { _data?: { uncompressedSize?: number } })._data
              ?.uncompressedSize || 0;
          total += size;
          if (total > 500 * 1024 * 1024)
            throw new Error("压缩包展开后超过 500MiB");
          if (
            f.dir ||
            name
              .split("/")
              .some((n) => n.startsWith(".") || n === "__MACOSX") ||
            !supported.test(name)
          )
            continue;
          const out = path.resolve(dest, name);
          if (!out.startsWith(dest + path.sep)) throw new Error("解包路径无效");
          await mkdir(path.dirname(out), { recursive: true });
          if (!existsSync(out))
            await writeFile(out, await f.async("nodebuffer"), { flag: "wx" });
          gathered.push(out);
        }
        continue;
      }
      if (supported.test(item.name)) gathered.push(file);
      else skipped.push(`${item.name}：不支持或临时文件`);
    }
  }
  await scan(root);
  const groups = new Map<string, Entry[]>(),
    hashes = new Set<string>();
  for (const file of gathered) {
    const info = await lstat(file);
    if (!info.size) continue;
    if (
      info.size >
      (images.test(file) ? 20 : /\.txt$/i.test(file) ? 10 : 200) * 1024 * 1024
    )
      throw new Error(`文件过大：${path.basename(file)}`);
    const hash = createHash("sha256");
    for await (const chunk of createReadStream(file)) hash.update(chunk);
    const digest = hash.digest("hex");
    if (hashes.has(digest)) {
      skipped.push(`${path.basename(file)}：本次扫描内容重复`);
      continue;
    }
    hashes.add(digest);
    const key = images.test(file) ? path.dirname(file) : file;
    const list = groups.get(key) || [];
    list.push({
      localPath: file,
      fileName: path.basename(file),
      size: info.size,
      sha256: digest,
    });
    groups.set(key, list);
  }
  const tasks = Array.from(groups.entries()).map(([folder, files]) => ({
    folder,
    files: files.sort((a, b) =>
      a.fileName.localeCompare(b.fileName, "zh-CN", { numeric: true }),
    ),
    uploadKey: stableUUID(folder + files.map((f) => f.sha256).join("")),
  }));
  for (const t of tasks) {
    if (t.files.length > 20)
      throw new Error(
        `${path.basename(t.folder)} 超过20张图片，请先按主题分组`,
      );
    if (
      t.files.every((f) => images.test(f.fileName)) &&
      t.files.reduce((n, f) => n + f.size, 0) > 100 * 1024 * 1024
    )
      throw new Error("图片组超过100MiB");
  }
  await mkdir(".local/folder-import", { recursive: true });
  await writeFile(
    ".local/folder-import/review.json",
    JSON.stringify({ root, tasks, skipped }, null, 2),
  );
  console.log(
    JSON.stringify(
      {
        groups: tasks.map((t) => ({
          title: path.basename(t.folder),
          files: t.files.map((f) => f.fileName),
        })),
        skipped,
        mode: apply ? "apply" : "dry-run",
      },
      null,
      2,
    ),
  );
  if (!apply) {
    console.log(
      "预检查清单：.local/folder-import/review.json；未发送网络请求。",
    );
    return;
  }
  const base = validateEndpoint(
      process.env.IMPORT_BASE_URL || process.env.APP_URL || "",
    ),
    username = process.env.BOOKROOM_USERNAME || process.env.ADMIN_USERNAME,
    password = process.env.BOOKROOM_PASSWORD || process.env.ADMIN_PASSWORD;
  if (!username || !password)
    throw new Error("请通过 BOOKROOM_USERNAME、BOOKROOM_PASSWORD 提供书房账号");
  const login = await fetch(base + "/api/auth/login", {
    method: "POST",
    headers: { Origin: base, "content-type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!login.ok) throw new Error("书房登录失败");
  const cookie = login.headers.get("set-cookie")?.split(";")[0] || "";
  async function request(route: string, method = "GET", data?: unknown) {
    const r = await fetch(base + "/api" + route, {
      method,
      headers: {
        Cookie: cookie,
        Origin: base,
        ...(data === undefined ? {} : { "content-type": "application/json" }),
      },
      ...(data === undefined ? {} : { body: JSON.stringify(data) }),
    });
    const value = await r.json();
    if (!r.ok) throw new Error(value.error || "请求失败");
    return value;
  }
  try {
    let courseId: string | undefined;
    if (course) {
      const list = await request("/courses");
      courseId = list.items.find(
        (c: { id: string; slug: string; name: string }) =>
          [c.id, c.slug, c.name].includes(course),
      )?.id;
      if (!courseId) throw new Error("没有找到指定科目");
    }
    const ai = await request("/ai/status");
    for (const task of tasks) {
      const response = await request("/uploads", "POST", {
        files: task.files.map(({ localPath, ...f }) => f),
        groupImages: true,
        uploadKey: task.uploadKey,
        ...(courseId ? { courseId } : {}),
      });
      for (const resource of response.items) {
        const remaining = [...task.files];
        for (const asset of resource.assets) {
          const index = remaining.findIndex(
            (f) => f.fileName === asset.fileName && f.size === asset.fileSize,
          );
          if (index < 0) throw new Error("文件映射异常");
          const file = remaining.splice(index, 1)[0];
          if (!asset.complete) {
            const uploaded = await fetch(
              base + `/api/uploads/${resource.id}/assets/${asset.id}`,
              {
                method: "PUT",
                headers: {
                  Origin: base,
                  Cookie: cookie,
                  "content-type": "application/octet-stream",
                  "content-length": String(file.size),
                },
                body: Readable.toWeb(
                  createReadStream(file.localPath),
                ) as ReadableStream,
                duplex: "half",
              } as RequestInit & { duplex: string },
            );
            if (!uploaded.ok)
              throw new Error((await uploaded.json()).error || "文件上传失败");
          }
          const prepared = await prepareLocalText(
            file.localPath,
            path.extname(file.fileName).slice(1).toLowerCase(),
            file.sha256,
          );
          await request(`/admin/assets/${asset.id}/text`, "PUT", prepared);
        }
        if (ai.configured && ai.cloudProcessing && resource.status === "DRAFT")
          await request(`/uploads/${resource.id}/arrange`, "POST", {});
        console.log(`待确认资料：${base}/uploads/${resource.id}`);
      }
    }
  } finally {
    await fetch(base + "/api/auth/logout", {
      method: "POST",
      headers: { Origin: base, Cookie: cookie },
    });
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
