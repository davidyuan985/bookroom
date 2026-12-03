import { defineConfig } from "prisma/config";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: { path: "prisma/sqlite-migrations", seed: "tsx scripts/seed.ts" },
  datasource: {
    url: process.env.DATABASE_URL?.startsWith("file:")
      ? "file:" +
        resolve(process.env.DATABASE_URL.slice(5)).replaceAll("\\", "/")
      : process.env.DATABASE_URL ||
        "file:" +
          resolve(".local/sqlite/bookroom.sqlite").replaceAll("\\", "/"),
  },
});
