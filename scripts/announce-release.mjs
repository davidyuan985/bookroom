#!/usr/bin/env node
import { randomUUID } from "node:crypto";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const Database = require("better-sqlite3");

function parseArgs(argv) {
  const args = { text: "", href: "/guide", dbPath: "", force: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--text" && argv[i + 1]) args.text = argv[++i];
    else if (a === "--href" && argv[i + 1]) args.href = argv[++i];
    else if (a === "--db" && argv[i + 1]) args.dbPath = argv[++i];
    else if (a === "--force") args.force = true;
  }
  return args;
}

const args = parseArgs(process.argv.slice(2));
if (!args.text.trim()) {
  console.error("Usage: node scripts/announce-release.mjs --text \"【更新公告】...\" [--href /guide] [--db path] [--force]");
  process.exit(1);
}

const envDb = (process.env.DATABASE_URL || "").replace(/^file:/, "");
const dbPath = args.dbPath || envDb || "/database/bookroom.sqlite";

const db = new Database(dbPath);
try {
  if (!args.force) {
    const existing = db
      .prepare("SELECT 1 FROM Notification WHERE text = ? LIMIT 1")
      .get(args.text.trim());
    if (existing) {
      console.log(JSON.stringify({ ok: true, skipped: true, reason: "already_announced" }));
      process.exit(0);
    }
  }

  const users = db
    .prepare("SELECT id FROM User WHERE disabled = 0")
    .all();

  const insert = db.prepare(
    "INSERT INTO Notification (id, userId, text, href, read, createdAt) VALUES (?, ?, ?, ?, 0, ?)",
  );
  const now = new Date().toISOString();
  const tx = db.transaction((rows) => {
    for (const u of rows) {
      insert.run(randomUUID(), u.id, args.text.trim(), args.href, now);
    }
  });
  tx(users);

  console.log(JSON.stringify({ ok: true, sentCount: users.length, href: args.href }));
} finally {
  db.close();
}
