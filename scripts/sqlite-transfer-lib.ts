import { Client, types } from "pg";
import Database from "better-sqlite3";
import { createReadStream, createWriteStream } from "node:fs";
import { readdir, lstat } from "node:fs/promises";
import { createInterface } from "node:readline";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { once } from "node:events";
import { courseNameKey } from "../src/lib/normalization";

type Column = { name: string; type: string };
type Table = { name: string; columns: Column[] };
const safeIdentifier = /^[A-Za-z][A-Za-z0-9_]*$/;
function quote(name: string) {
  if (!safeIdentifier.test(name)) throw new Error("非法数据库标识");
  return '"' + name + '"';
}
export async function fileHash(file: string) {
  const hash = createHash("sha256");
  for await (const part of createReadStream(file)) hash.update(part);
  return hash.digest("hex");
}
export async function exportSnapshot(
  sourceURL: string,
  snapshot: string,
  dataDir: string,
) {
  types.setTypeParser(
    1114,
    (value) => new Date(value.endsWith("Z") ? value : value + "Z"),
  );
  const client = new Client({ connectionString: sourceURL });
  await client.connect();
  const output = createWriteStream(snapshot, { flags: "wx", mode: 0o600 });
  let outputError: Error | undefined;
  output.on("error", (e) => {
    outputError = e;
  });
  async function line(value: unknown) {
    if (outputError) throw outputError;
    if (!output.write(JSON.stringify(value) + "\n"))
      await once(output, "drain");
  }
  try {
    await client.query("BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY");
    const columns = await client.query<{
      table_name: string;
      column_name: string;
      data_type: string;
    }>(
      "SELECT table_name,column_name,data_type FROM information_schema.columns WHERE table_schema='public' AND table_name <> '_prisma_migrations' ORDER BY table_name,ordinal_position",
    );
    const tables: Table[] = [];
    for (const c of columns.rows) {
      let table = tables.find((t) => t.name === c.table_name);
      if (!table) {
        table = { name: c.table_name, columns: [] };
        tables.push(table);
      }
      table.columns.push({ name: c.column_name, type: c.data_type });
    }
    await line({ type: "header", version: 1, tables });
    for (const table of tables) {
      await client.query(
        `DECLARE source_rows NO SCROLL CURSOR FOR SELECT * FROM ${quote(table.name)}`,
      );
      while (true) {
        const batch = await client.query("FETCH FORWARD 100 FROM source_rows");
        for (const row of batch.rows)
          await line({ type: "row", table: table.name, data: row });
        if (batch.rows.length < 100) break;
      }
      await client.query("CLOSE source_rows");
    }
    await client.query("COMMIT");
    const items: { name: string; size: number; sha256: string }[] = [];
    for (const entry of await readdir(dataDir, { withFileTypes: true }))
      if (entry.isFile() && /^[0-9a-f-]{36}\.(blob|part)$/i.test(entry.name)) {
        const file = join(dataDir, entry.name),
          stat = await lstat(file);
        items.push({
          name: entry.name,
          size: stat.size,
          sha256: await fileHash(file),
        });
      }
    await line({ type: "files", items });
    output.end();
    await once(output, "finish");
  } catch (e) {
    output.destroy();
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    await client.end();
  }
}
function bind(value: unknown, column: Column): string | number | null {
  if (value === null || value === undefined) return null;
  if (
    column.type === "ARRAY" ||
    column.type === "jsonb" ||
    column.type === "json"
  )
    return JSON.stringify(value);
  if (column.type.includes("timestamp")) {
    const date =
      typeof value === "string" && !/(?:Z|[+-]\d\d:\d\d)$/.test(value)
        ? value + "Z"
        : value;
    const time = new Date(date as string).getTime();
    if (!Number.isFinite(time)) throw new Error("无效迁移时间");
    return time;
  }
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string" || typeof value === "number") return value;
  throw new Error("不支持的迁移字段类型");
}
export async function importSnapshot(
  snapshot: string,
  target: string,
  dataDir: string,
) {
  const sql = new Database(target);
  sql.pragma("foreign_keys=ON");
  sql.pragma("busy_timeout=1000");
  const counts: Record<string, number> = {};
  let header: Table[] | undefined,
    filesVerified = 0,
    filesSeen = false;
  try {
    sql.exec("BEGIN IMMEDIATE; PRAGMA defer_foreign_keys=ON;");
    const lines = createInterface({
      input: createReadStream(snapshot),
      crlfDelay: Infinity,
    });
    for await (const line of lines) {
      if (Buffer.byteLength(line) > 4 * 1024 * 1024)
        throw new Error("迁移行过大");
      const record = JSON.parse(line);
      if (record.type === "header") {
        if (header || record.version !== 1 || !Array.isArray(record.tables))
          throw new Error("快照头无效");
        header = record.tables;
        for (const table of header!) {
          quote(table.name);
          if (
            (
              sql
                .prepare(`SELECT count(*) AS n FROM ${quote(table.name)}`)
                .get() as { n: number }
            ).n
          )
            throw new Error("拒绝导入非空数据库");
          counts[table.name] = 0;
        }
      } else if (record.type === "row") {
        if (!header || filesSeen) throw new Error("快照记录顺序无效");
        const table = header.find((t) => t.name === record.table);
        if (!table) throw new Error("快照表无效");
        const columns = table.columns.map((c) => c.name);
        const values = table.columns.map((c) => bind(record.data[c.name], c));
        if (table.name === "Course") {
          columns.push("nameKey");
          values.push(courseNameKey(record.data.name));
        }
        if (table.name === "AiAttempt") {
          for (const field of ["inputTokens", "outputTokens"]) {
            columns.push(field);
            const value = record.data.result?.usage?.[field];
            values.push(
              Number.isSafeInteger(value) && value >= 0 && value <= 2000000
                ? value
                : 0,
            );
          }
        }
        sql
          .prepare(
            `INSERT INTO ${quote(table.name)} (${columns.map(quote).join(",")}) VALUES (${columns.map(() => "?").join(",")})`,
          )
          .run(...values);
        const keys = (
          sql.prepare(`PRAGMA table_info(${quote(table.name)})`).all() as {
            name: string;
            pk: number;
          }[]
        )
          .filter((c) => c.pk)
          .sort((a, b) => a.pk - b.pk);
        if (!keys.length) throw new Error("迁移表缺少主键");
        const copied = sql
          .prepare(
            `SELECT ${columns.map(quote).join(",")} FROM ${quote(table.name)} WHERE ${keys.map((c) => quote(c.name) + " IS ?").join(" AND ")}`,
          )
          .get(...keys.map((k) => values[columns.indexOf(k.name)])) as Record<
          string,
          unknown
        >;
        if (
          !copied ||
          JSON.stringify(columns.map((c) => copied[c])) !==
            JSON.stringify(values)
        )
          throw new Error("迁移字段校验失败：" + table.name);
        counts[table.name]++;
      } else if (record.type === "files") {
        if (!header || filesSeen || !Array.isArray(record.items))
          throw new Error("附件快照无效");
        filesSeen = true;
        for (const file of record.items) {
          if (
            typeof file.name !== "string" ||
            !/^[0-9a-f-]{36}\.(blob|part)$/i.test(file.name)
          )
            throw new Error("附件路径无效");
          const path = join(dataDir, file.name),
            stat = await lstat(path);
          if (
            !stat.isFile() ||
            stat.isSymbolicLink() ||
            stat.size !== file.size ||
            (await fileHash(path)) !== file.sha256
          )
            throw new Error("附件校验失败：" + file.name);
          filesVerified++;
        }
      } else throw new Error("快照记录无效");
    }
    if (!header || !filesSeen) throw new Error("快照不完整");
    for (const [table, count] of Object.entries(counts))
      if (
        (
          sql.prepare(`SELECT count(*) AS n FROM ${quote(table)}`).get() as {
            n: number;
          }
        ).n !== count
      )
        throw new Error("记录数校验失败：" + table);
    if (
      (sql.pragma("foreign_key_check") as unknown[]).length ||
      (sql.pragma("integrity_check") as { integrity_check: string }[]).some(
        (r) => r.integrity_check !== "ok",
      )
    )
      throw new Error("外键或完整性校验失败");
    sql.exec("COMMIT");
    return { counts, filesVerified };
  } catch (e) {
    if (sql.inTransaction) sql.exec("ROLLBACK");
    throw e;
  } finally {
    sql.close();
  }
}
