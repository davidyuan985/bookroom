import { readFile, mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve, join } from "node:path";
import { parseEnv } from "node:util";
import { spawn } from "node:child_process";
import Database from "better-sqlite3";
import { exportSnapshot, importSnapshot } from "./sqlite-transfer-lib";
async function main() {
  const args = process.argv.slice(2);
  let envFile = "",
    out = "",
    apply = false;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--source-env") envFile = args[++i] || "";
    else if (args[i] === "--out") out = args[++i] || "";
    else if (args[i] === "--apply") apply = true;
    else if (args[i] !== "--dry-run") throw new Error("未知迁移参数");
  }
  if (!envFile || !out)
    throw new Error(
      "用法：pnpm db:convert --source-env 原环境文件 --out 新SQLite路径 [--apply]",
    );
  const original = parseEnv(await readFile(envFile, "utf8"));
  const source = original.DATABASE_URL;
  if (
    !source ||
    !["postgres:", "postgresql:"].includes(new URL(source).protocol)
  )
    throw new Error("源数据库必须是原 PostgreSQL");
  const target = resolve(out);
  await mkdir(dirname(target), { recursive: true });
  const probe = new Database(target);
  try {
    const tables = probe
      .prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name <> '_prisma_migrations'",
      )
      .all() as { name: string }[];
    for (const t of tables)
      if (
        (
          probe
            .prepare(
              `SELECT count(*) AS n FROM "${t.name.replaceAll('"', '""')}"`,
            )
            .get() as { n: number }
        ).n
      )
        throw new Error("目标数据库非空，不会覆盖");
  } finally {
    probe.close();
  }
  if (!apply) {
    console.log(
      "迁移预检查通过；请先停止网站写入，添加 --apply 执行。未访问或修改源数据库。",
    );
    return;
  }
  const data = resolve(original.DATA_DIR || "data");
  const snapshot = join(dirname(target), `source-${Date.now()}.ndjson`);
  await exportSnapshot(source, snapshot, data);
  const child = spawn(
    process.execPath,
    ["node_modules/prisma/build/index.js", "migrate", "deploy"],
    {
      env: {
        ...process.env,
        DATABASE_URL: "file:" + target.replaceAll("\\", "/"),
      },
      stdio: "inherit",
      windowsHide: true,
    },
  );
  const code = await new Promise<number>((r) =>
    child.once("exit", (c) => r(c ?? 1)),
  );
  if (code) throw new Error("SQLite初始化迁移失败，源数据库未更改");
  const report = await importSnapshot(snapshot, target, data);
  await writeFile(
    target + ".verification.json",
    JSON.stringify(
      { verifiedAt: new Date().toISOString(), ...report },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  console.log(
    JSON.stringify({
      verified: true,
      tables: Object.keys(report.counts).length,
      records: Object.values(report.counts).reduce((a, b) => a + b, 0),
      filesVerified: report.filesVerified,
    }),
  );
  console.log(
    "验证通过。原 PostgreSQL 与环境配置保持不变，确认后再切换 DATABASE_URL。",
  );
}
main().catch((error) => {
  console.error((error as Error).message);
  process.exitCode = 1;
});
