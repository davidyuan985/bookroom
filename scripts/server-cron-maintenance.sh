#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/srv/bookroom"
BACKUP_DIR="/srv/bookroom/backups"
DB_PATH="/srv/bookroom/database/bookroom.sqlite"
RETENTION_DAYS=7

mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/bookroom-${STAMP}.sqlite"

# Hot SQLite backup via container sqlite3 or host sqlite3
if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_PATH" ".backup '${BACKUP_FILE}'"
else
  docker compose -f "${APP_DIR}/docker-compose.yml" exec -T app node -e '
    const Database = require("better-sqlite3");
    const db = new Database("/database/bookroom.sqlite", { readonly: true });
    db.backup("/database/backup-tmp.sqlite").then(() => {
      db.close();
      process.exit(0);
    }).catch((err) => { console.error(err); process.exit(1); });
  '
  mv "/srv/bookroom/database/backup-tmp.sqlite" "$BACKUP_FILE"
fi

gzip -f "$BACKUP_FILE"
find "$BACKUP_DIR" -name 'bookroom-*.sqlite.gz' -type f -mtime "+${RETENTION_DAYS}" -delete

# Run app-level maintenance & profile cache refresh if tsx/node script is present
docker compose -f "${APP_DIR}/docker-compose.yml" exec -T app sh -lc \
  'if [ -f dist-scripts/maintenance.js ]; then node dist-scripts/maintenance.js; fi' || true
