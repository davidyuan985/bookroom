#!/usr/bin/env node
import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";

const FORBIDDEN_PATH_PATTERNS = [
  /(^|\/)(data|uploads|previews|backups|\.local|\.dsh)\//i,
  /\.(sqlite|sqlite-wal|sqlite-shm|db|pem|key|p12|pfx|tar\.gz|zip)$/i,
  /(^|\/)\.env($|\.(?!example$))/i,
];

const MAX_TRACKED_BINARY_BYTES = 2 * 1024 * 1024; // 2 MiB guard for tracked assets

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);

const violations = [];

for (const file of tracked) {
  if (FORBIDDEN_PATH_PATTERNS.some((re) => re.test(file))) {
    violations.push(`Forbidden tracked path/extension: ${file}`);
    continue;
  }
  try {
    const st = statSync(file);
    if (st.size > MAX_TRACKED_BINARY_BYTES) {
      violations.push(
        `Tracked file exceeds ${MAX_TRACKED_BINARY_BYTES} bytes (${st.size} bytes): ${file}`,
      );
    }
  } catch {
    // Ignore deleted-in-working-tree files
  }
}

if (violations.length > 0) {
  console.error("Repo hygiene check FAILED:");
  for (const v of violations) console.error(" -", v);
  process.exit(1);
}

console.log(
  JSON.stringify({ ok: true, checkedFiles: tracked.length, violations: 0 }),
);
