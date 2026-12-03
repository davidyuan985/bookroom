import { spawn } from "node:child_process";
import { createWriteStream } from "node:fs";
import { mkdir, link, rm, stat, access } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

async function main() {
  const args = process.argv.slice(2),
    options: Record<string, string> = {};
  for (let i = 0; i < args.length; i += 2) {
    if (!["--host", "--dir", "--out"].includes(args[i]) || !args[i + 1])
      throw new Error(
        "用法：pnpm backup:export --host user@server --dir /srv/bookroom --out .backups/bookroom.tar",
      );
    options[args[i]] = args[i + 1];
  }
  const host = options["--host"],
    dir = options["--dir"],
    out = options["--out"];
  if (
    !host ||
    !/^([a-zA-Z0-9_.-]+@)?[a-zA-Z0-9][a-zA-Z0-9_.-]*$/.test(host) ||
    !dir ||
    !/^\/[a-zA-Z0-9_/-]+$/.test(dir) ||
    !out
  )
    throw new Error(
      "需要合法 SSH 主机、绝对服务器目录和输出路径；请在 SSH 配置中指定端口与密钥",
    );
  const target = path.resolve(out);
  await mkdir(path.dirname(target), { recursive: true });
  // Fail before pausing the server when the requested destination already exists.
  try {
    await access(target);
    throw new Error(`备份已存在：${target}`);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const partial = target + `.${randomUUID()}.partial`;
  const child = spawn(
    "ssh",
    [
      "-T",
      "-o",
      "BatchMode=yes",
      host,
      `cd '${dir}' && sh deploy/export-backup.sh`,
    ],
    { stdio: ["ignore", "pipe", "inherit"] },
  );
  const ended = new Promise<number | null>((resolve, reject) => {
    child.on("error", reject);
    child.on("close", resolve);
  });
  try {
    const results = await Promise.all([
      pipeline(
        child.stdout!,
        createWriteStream(partial, { flags: "wx", mode: 0o600 }),
      ),
      ended,
    ]);
    if (results[1] !== 0) throw new Error(`SSH 备份失败 (${results[1]})`);
    if (!(await stat(partial)).size) throw new Error("备份为空");
    await link(partial, target);
    console.log(`备份已保存：${target}`);
  } finally {
    child.kill();
    await rm(partial, { force: true });
  }
}
main().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
