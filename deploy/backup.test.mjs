import test from "node:test";
import assert from "node:assert/strict";
import {
  copyFile,
  mkdtemp,
  mkdir,
  readFile,
  readdir,
  rm,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { tmpdir } from "node:os";
import Database from "better-sqlite3";
import {
  restoreBackup,
  snapshotDatabase,
  validateArchive,
} from "./sqlite-backup.mjs";

function header(name, size, type = "0") {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, "utf8");
  for (const [offset, width, value] of [
    [100, 8, 0o600],
    [108, 8, 1000],
    [116, 8, 1000],
    [124, 12, size],
    [136, 12, 0],
  ]) {
    block.write(
      value.toString(8).padStart(width - 1, "0") + "\0",
      offset,
      width,
      "ascii",
    );
  }
  block.fill(32, 148, 156);
  block.write(type, 156);
  block.write("ustar\0", 257);
  block.write("00", 263);
  const checksum = block.reduce((sum, byte) => sum + byte, 0);
  block.write(checksum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
  return block;
}
function archive(entries) {
  const chunks = [];
  for (const { name, data = Buffer.alloc(0), type = "0" } of entries) {
    chunks.push(
      header(name, data.length, type),
      data,
      Buffer.alloc((512 - (data.length % 512)) % 512),
    );
  }
  return Buffer.concat([...chunks, Buffer.alloc(1024)]);
}
const resource = "data/12345678-1234-1234-1234-123456789abc.blob";
async function fixture(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "bookroom-backup-test-"));
  const source = path.join(dir, "source.sqlite");
  const db = new Database(source);
  db.pragma("journal_mode=WAL");
  db.pragma("wal_autocheckpoint=0");
  db.exec(
    "CREATE TABLE records (id TEXT PRIMARY KEY, text TEXT); INSERT INTO records VALUES ('id-preserved', '保留正文');",
  );
  t.after(async () => {
    if (db.open) db.close();
    await rm(dir, { recursive: true, force: true });
  });
  const snapshot = path.join(dir, "snapshot.sqlite");
  await snapshotDatabase(source, snapshot);
  const content = await readFile(snapshot);
  const entries = [
    { name: "database/", type: "5" },
    { name: "database/bookroom.sqlite", data: content },
    { name: "data/", type: "5" },
    { name: resource, data: Buffer.from("private attachment\0payload") },
  ];
  return { dir, db, snapshot, entries };
}

test("checkpointed snapshot and full restore preserve committed WAL data and attachments", async (t) => {
  const f = await fixture(t);
  const snapshotDb = new Database(f.snapshot, { readonly: true });
  assert.deepEqual(snapshotDb.prepare("SELECT * FROM records").get(), {
    id: "id-preserved",
    text: "保留正文",
  });
  snapshotDb.close();
  const tar = path.join(f.dir, "backup.tar");
  await writeFile(tar, archive(f.entries));
  assert.equal((await validateArchive(tar)).length, 4);
  const databaseDir = path.join(f.dir, "database"),
    dataDir = path.join(f.dir, "data");
  await mkdir(databaseDir);
  await mkdir(dataDir);
  await restoreBackup(tar, databaseDir, dataDir);
  assert.deepEqual(
    await readFile(path.join(dataDir, path.basename(resource))),
    f.entries[3].data,
  );
  const restored = new Database(path.join(databaseDir, "bookroom.sqlite"), {
    readonly: true,
  });
  assert.equal(
    restored
      .prepare("SELECT text FROM records WHERE id='id-preserved'")
      .pluck()
      .get(),
    "保留正文",
  );
  restored.close();
  await assert.rejects(restoreBackup(tar, databaseDir, dataDir), /nonempty/);
});

test("the actual tar exporter format passes archive validation", async (t) => {
  const f = await fixture(t);
  await mkdir(path.join(f.dir, "database"));
  await mkdir(path.join(f.dir, "data"));
  await copyFile(f.snapshot, path.join(f.dir, "database/bookroom.sqlite"));
  await writeFile(path.join(f.dir, resource), f.entries[3].data);
  const bash =
    process.env.BOOKROOM_TEST_SH ||
    (process.platform === "win32"
      ? "C:/Program Files/Git/bin/bash.exe"
      : "bash");
  await promisify(execFile)(
    bash,
    ["-c", "tar --format=ustar -cf real.tar database data"],
    { cwd: f.dir },
  );
  assert.equal((await validateArchive(path.join(f.dir, "real.tar"))).length, 4);
});

test("unsafe, ambiguous and damaged archives fail before creating restored files", async (t) => {
  const f = await fixture(t);
  const bad = [
    [...f.entries, { name: "data/../../outside", data: Buffer.from("bad") }],
    [
      ...f.entries,
      { name: "data/12345678-1234-1234-1234-123456789abc.part", type: "2" },
    ],
    [...f.entries, f.entries[1]],
    [...f.entries, { name: "pax", type: "x" }],
    f.entries.filter((entry) => entry.name !== "database/bookroom.sqlite"),
  ];
  const databaseDir = path.join(f.dir, "database"),
    dataDir = path.join(f.dir, "data");
  await mkdir(databaseDir);
  await mkdir(dataDir);
  for (let i = 0; i < bad.length; i++) {
    const tar = path.join(f.dir, `bad-${i}.tar`);
    await writeFile(tar, archive(bad[i]));
    await assert.rejects(restoreBackup(tar, databaseDir, dataDir));
    assert.deepEqual(await readdir(databaseDir), []);
    assert.deepEqual(await readdir(dataDir), []);
  }
  const valid = archive(f.entries);
  for (const [name, bytes] of [
    ["truncated", valid.subarray(0, valid.length - 1)],
    ["trailing", Buffer.concat([valid, Buffer.alloc(512, 65)])],
    ["checksum", Buffer.from(valid)],
  ]) {
    if (name === "checksum") bytes[0] ^= 1;
    const tar = path.join(f.dir, `${name}.tar`);
    await writeFile(tar, bytes);
    await assert.rejects(validateArchive(tar));
  }
});

test("hidden sidecars and existing attachments prevent restore without overwriting", async (t) => {
  const f = await fixture(t);
  const tar = path.join(f.dir, "backup.tar");
  await writeFile(tar, archive(f.entries));
  for (const target of ["database", "data"]) {
    const databaseDir = path.join(f.dir, `database-${target}`),
      dataDir = path.join(f.dir, `data-${target}`);
    await mkdir(databaseDir);
    await mkdir(dataDir);
    const sentinel = path.join(
      target === "database" ? databaseDir : dataDir,
      ".existing",
    );
    await writeFile(sentinel, "preserve me");
    await assert.rejects(restoreBackup(tar, databaseDir, dataDir), /nonempty/);
    assert.equal(await readFile(sentinel, "utf8"), "preserve me");
  }
});
