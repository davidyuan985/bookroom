import { existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { spawn } from "node:child_process";
import Database from "better-sqlite3";
if (existsSync(".env")) process.loadEnvFile(".env");
const url = process.env.DATABASE_URL;
if (!url?.startsWith("file:"))
  throw new Error(
    "请先设置 SQLite DATABASE_URL；旧资料请使用 db:convert 迁移，不会自动重置。",
  );
const file = resolve(url.slice(5));
mkdirSync(dirname(file), { recursive: true });
new Database(file).close();
const child = spawn(
  process.execPath,
  ["node_modules/prisma/build/index.js", "migrate", "deploy"],
  {
    env: { ...process.env, DATABASE_URL: "file:" + file.replaceAll("\\", "/") },
    stdio: "inherit",
    windowsHide: true,
  },
);
child.once("error", () => {
  process.exitCode = 1;
});
child.once("exit", (code) => {
  process.exitCode = code ?? 1;
  if (!code) console.log("SQLite 已准备好，无需常驻数据库服务。");
});
