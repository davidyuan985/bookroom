// Run only with the app stopped. No database connection survives snapshot creation.
import { createReadStream, createWriteStream } from "node:fs";
import {
  chmod,
  copyFile,
  lstat,
  mkdir,
  mkdtemp,
  open,
  readdir,
  rm,
} from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { spawn } from "node:child_process";
import { pathToFileURL } from "node:url";

const databaseName = "database/bookroom.sqlite";
const resourceName =
  /^data\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(blob|part)$/i;
const sqliteHeader = Buffer.from("SQLite format 3\0");
function assert(condition, message) {
  if (!condition) throw new Error(message);
}
function octal(buffer) {
  const value = buffer.toString("ascii").replace(/\0.*$/, "").trim();
  assert(/^[0-7]+$/.test(value), "Invalid tar number");
  const number = parseInt(value, 8);
  assert(Number.isSafeInteger(number), "Tar entry is too large");
  return number;
}
function text(buffer) {
  return buffer.toString("utf8").replace(/\0.*$/, "");
}
async function readExactly(file, size, position) {
  const buffer = Buffer.alloc(size);
  let offset = 0;
  while (offset < size) {
    const { bytesRead } = await file.read(
      buffer,
      offset,
      size - offset,
      position + offset,
    );
    assert(bytesRead > 0, "Truncated archive");
    offset += bytesRead;
  }
  return buffer;
}

// Only the small fixed-path ustar format emitted by our exporter is accepted.
// Reject links, devices, PAX/GNU overrides, duplicates, traversal and truncation.
export async function validateArchive(archive) {
  assert((await lstat(archive)).isFile(), "Archive must be a regular file");
  const file = await open(archive, "r");
  const entries = [];
  const names = new Set();
  try {
    const { size: archiveSize } = await file.stat();
    assert(archiveSize % 512 === 0, "Truncated tar block");
    let offset = 0;
    let ended = false;
    while (offset < archiveSize) {
      const header = await readExactly(file, 512, offset);
      offset += 512;
      if (header.every((byte) => byte === 0)) {
        assert(offset + 512 <= archiveSize, "Missing tar terminator");
        // Read padding in bounded chunks instead of buffering a malicious tail.
        while (offset < archiveSize) {
          const tail = await readExactly(
            file,
            Math.min(64 * 1024, archiveSize - offset),
            offset,
          );
          assert(
            tail.every((byte) => byte === 0),
            "Unexpected content after tar terminator",
          );
          offset += tail.length;
        }
        ended = true;
        break;
      }
      let checksum = 0;
      for (let i = 0; i < 512; i++)
        checksum += i >= 148 && i < 156 ? 32 : header[i];
      assert(
        checksum === octal(header.subarray(148, 156)),
        "Tar checksum mismatch",
      );
      assert(
        text(header.subarray(257, 263)) === "ustar",
        "Only ustar archives are supported",
      );
      assert(!text(header.subarray(345, 500)), "Tar prefixes are not allowed");
      assert(!text(header.subarray(157, 257)), "Tar links are not allowed");
      const name = text(header.subarray(0, 100));
      const type = header[156];
      const size = octal(header.subarray(124, 136));
      const directory = type === 53;
      assert(
        directory || type === 48 || type === 0,
        "Only regular files and directories are allowed",
      );
      assert(
        directory
          ? ["database/", "data/"].includes(name) && size === 0
          : name === databaseName || resourceName.test(name),
        `Unsafe archive entry: ${name}`,
      );
      assert(!names.has(name), `Duplicate archive entry: ${name}`);
      assert(entries.length < 100_000, "Too many archive entries");
      assert(size <= archiveSize - offset, "Truncated archive entry");
      names.add(name);
      if (name === databaseName) {
        assert(size >= 512, "SQLite database is empty");
        assert(
          (await readExactly(file, 16, offset)).equals(sqliteHeader),
          "Not a SQLite database",
        );
      }
      entries.push({ name, size, offset, directory });
      offset += Math.ceil(size / 512) * 512;
    }
    assert(
      ended && names.has(databaseName) && names.has("data/"),
      "Incomplete backup archive",
    );
    return entries;
  } finally {
    await file.close();
  }
}

async function sqlite() {
  return (await import("better-sqlite3")).default;
}
export async function snapshotDatabase(source, destination) {
  assert((await lstat(source)).isFile(), "SQLite database must already exist");
  const Database = await sqlite();
  const db = new Database(source, { fileMustExist: true, timeout: 5000 });
  try {
    const checkpoint = db.pragma("wal_checkpoint(TRUNCATE)")[0];
    assert(
      checkpoint?.busy === 0,
      "SQLite checkpoint busy: stop every writer before backup",
    );
    assert(
      db.pragma("quick_check", { simple: true }) === "ok",
      "SQLite integrity check failed",
    );
  } finally {
    db.close();
  }
  // Safe because the caller holds the maintenance lock and has stopped all writers.
  await copyFile(source, destination);
  await chmod(destination, 0o600);
}

async function exportBackup(databaseOnly) {
  const stage = await mkdtemp(path.join(tmpdir(), "bookroom-snapshot-"));
  try {
    await mkdir(path.join(stage, "database"), { mode: 0o700 });
    const snapshot = path.join(stage, databaseName);
    await snapshotDatabase("/database/bookroom.sqlite", snapshot);
    if (databaseOnly) {
      await pipeline(createReadStream(snapshot), process.stdout);
      return;
    }
    for (const name of await readdir("/data")) {
      assert(
        resourceName.test(`data/${name}`) &&
          (await lstat(`/data/${name}`)).isFile(),
        `Unexpected resource entry: ${name}`,
      );
    }
    const tar = spawn(
      "tar",
      [
        "--format=ustar",
        "-cf",
        "-",
        "-C",
        stage,
        "database",
        "-C",
        "/",
        "data",
      ],
      { stdio: ["ignore", "pipe", "inherit"] },
    );
    const ended = new Promise((resolve, reject) => {
      tar.once("error", reject);
      tar.once("close", (code) =>
        code === 0 ? resolve() : reject(new Error(`tar failed (${code})`)),
      );
    });
    try {
      await Promise.all([pipeline(tar.stdout, process.stdout), ended]);
    } finally {
      if (tar.exitCode === null) tar.kill();
    }
  } finally {
    await rm(stage, { recursive: true, force: true });
  }
}

export async function restoreBackup(
  archive,
  databaseDir = "/database",
  dataDir = "/data",
) {
  const entries = await validateArchive(archive);
  // Empty means truly empty: WAL/SHM, hidden files and even empty databases refuse restore.
  for (const dir of [databaseDir, dataDir]) {
    assert(
      (await lstat(dir)).isDirectory(),
      "Restore targets must be existing directories",
    );
    assert(
      (await readdir(dir)).length === 0,
      `Refusing nonempty restore target: ${dir}`,
    );
  }
  for (const entry of entries) {
    if (entry.directory) continue;
    const target =
      entry.name === databaseName
        ? path.join(databaseDir, "bookroom.sqlite")
        : path.join(dataDir, entry.name.slice(5));
    // Exclusive creation plus our fixed flat namespace avoids tar extraction path surprises.
    if (entry.size === 0) {
      const file = await open(target, "wx", 0o600);
      await file.close();
    } else
      await pipeline(
        createReadStream(archive, {
          start: entry.offset,
          end: entry.offset + entry.size - 1,
        }),
        createWriteStream(target, { flags: "wx", mode: 0o600 }),
      );
  }
  const Database = await sqlite();
  const db = new Database(path.join(databaseDir, "bookroom.sqlite"), {
    readonly: true,
    fileMustExist: true,
  });
  try {
    assert(
      db.pragma("quick_check", { simple: true }) === "ok",
      "Restored database integrity check failed",
    );
  } finally {
    db.close();
  }
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href
) {
  try {
    const command = process.argv[2];
    if (command === "export" || command === "database")
      await exportBackup(command === "database");
    else if (command === "restore" && process.argv[3])
      await restoreBackup(process.argv[3]);
    else
      throw new Error(
        "Usage: node deploy/sqlite-backup.mjs export|database|restore ARCHIVE",
      );
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
