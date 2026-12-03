import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { resolve, join } from "node:path";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import Database from "better-sqlite3";
if (existsSync(".env")) process.loadEnvFile(".env");
await mkdir(".local", { recursive: true });
const directory = await mkdtemp(resolve(".local", "sqlite-tests-"));
await mkdir(join(directory, "files"));
const file = join(directory, "tests.sqlite");
new Database(file).close();
const environment = {
  ...process.env,
  DATABASE_URL: "file:" + file.replaceAll("\\", "/"),
  DATA_DIR: join(directory, "files"),
  BOOKROOM_TEST_DATABASE: "1",
  DEEPSEEK_API_KEY: "",
  CONTENT_PROCESSING_MODE: "local",
};
async function run(script: string, args: string[]) {
  const child = spawn(process.execPath, [script, ...args], {
    env: environment,
    stdio: "inherit",
    windowsHide: true,
  });
  return new Promise<number>((resolve, reject) => {
    child.once("error", reject);
    child.once("exit", (code) => resolve(code ?? 1));
  });
}
let code = await run("node_modules/prisma/build/index.js", [
  "migrate",
  "deploy",
]);
if (!code) {
  const fixture = new Database(file);
  fixture
    .prepare(
      'INSERT INTO "User" (id,username,passwordHash,nickname,role) VALUES (?,?,?,?,?)',
    )
    .run(
      randomUUID(),
      "integration_baseline",
      "unused",
      "测试基准管理员",
      "ADMIN",
    );
  fixture.close();
  code = await run("node_modules/vitest/vitest.mjs", [
    "run",
    "--config",
    "vitest.integration.config.ts",
    ...process.argv.slice(2),
  ]);
}
if (!code) await rm(directory, { recursive: true, force: true });
else console.log("失败现场保存在独立 .local/sqlite-tests-* 目录。");
process.exitCode = code;
