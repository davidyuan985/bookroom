import { afterEach, expect, it } from "vitest";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Database from "better-sqlite3";
import { importSnapshot } from "../../scripts/sqlite-transfer-lib";
const dirs: string[] = [];
afterEach(async () => {
  for (const d of dirs.splice(0)) await rm(d, { recursive: true, force: true });
});
it("preserves IDs, UTC time, arrays and usage; refuses nonempty targets", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sqlite-transfer-"));
  dirs.push(dir);
  const dbFile = join(dir, "target.sqlite"),
    snapshot = join(dir, "source.ndjson");
  const sql = new Database(dbFile);
  sql.exec(
    'CREATE TABLE "Course" (id TEXT PRIMARY KEY,name TEXT,nameKey TEXT UNIQUE,aliases JSON,createdAt INTEGER); CREATE TABLE "AiAttempt" (id TEXT PRIMARY KEY,result JSON,inputTokens INTEGER,outputTokens INTEGER)',
  );
  sql.close();
  const lines = [
    {
      type: "header",
      version: 1,
      tables: [
        {
          name: "Course",
          columns: [
            { name: "id", type: "uuid" },
            { name: "name", type: "text" },
            { name: "aliases", type: "ARRAY" },
            { name: "createdAt", type: "timestamp without time zone" },
          ],
        },
        {
          name: "AiAttempt",
          columns: [
            { name: "id", type: "uuid" },
            { name: "result", type: "jsonb" },
          ],
        },
      ],
    },
    {
      type: "row",
      table: "Course",
      data: {
        id: "course-id",
        name: " Ａ Test ",
        aliases: ["别名"],
        createdAt: "2026-11-29T08:00:00.123Z",
      },
    },
    {
      type: "row",
      table: "AiAttempt",
      data: {
        id: "question-id",
        result: { usage: { inputTokens: 12, outputTokens: 3 } },
      },
    },
    { type: "files", items: [] },
  ];
  await writeFile(snapshot, lines.map((x) => JSON.stringify(x)).join("\n"));
  const report = await importSnapshot(snapshot, dbFile, dir);
  expect(report.counts.Course).toBe(1);
  const check = new Database(dbFile);
  expect(check.prepare('SELECT * FROM "Course"').get()).toMatchObject({
    id: "course-id",
    nameKey: "a test",
    aliases: '["别名"]',
    createdAt: Date.parse("2026-11-29T08:00:00.123Z"),
  });
  expect(check.prepare('SELECT * FROM "AiAttempt"').get()).toMatchObject({
    inputTokens: 12,
    outputTokens: 3,
  });
  check.close();
  await expect(importSnapshot(snapshot, dbFile, dir)).rejects.toThrow(/非空/);
});
it("rolls back when snapshot has invalid references or changed attachment bytes", async () => {
  const dir = await mkdtemp(join(tmpdir(), "sqlite-transfer-"));
  dirs.push(dir);
  const dbFile = join(dir, "target.sqlite"),
    snapshot = join(dir, "source.ndjson");
  const sql = new Database(dbFile);
  sql.exec('CREATE TABLE "User" (id TEXT PRIMARY KEY)');
  sql.close();
  await writeFile(
    snapshot,
    [
      {
        type: "header",
        version: 1,
        tables: [{ name: "User", columns: [{ name: "id", type: "uuid" }] }],
      },
      { type: "row", table: "User", data: { id: "preserve" } },
      {
        type: "files",
        items: [
          {
            name: "00000000-0000-0000-0000-000000000000.blob",
            size: 1,
            sha256: "0".repeat(64),
          },
        ],
      },
    ]
      .map((x) => JSON.stringify(x))
      .join("\n"),
  );
  await writeFile(join(dir, "00000000-0000-0000-0000-000000000000.blob"), "x");
  await expect(importSnapshot(snapshot, dbFile, dir)).rejects.toThrow(/附件/);
  const check = new Database(dbFile);
  expect(check.prepare('SELECT count(*) AS n FROM "User"').get()).toEqual({
    n: 0,
  });
  check.close();
});
