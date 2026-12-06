#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/srv/bookroom"
COMPOSE_FILE="${APP_DIR}/compose.yaml"
BACKUP_DIR="/srv/bookroom/backups"
RETENTION_DAYS=7

mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d-%H%M%S)"
BACKUP_FILE="${BACKUP_DIR}/bookroom-${STAMP}.sqlite"

# Hot SQLite backup from bookroom-app-1 container
docker compose -f "$COMPOSE_FILE" exec -T app node -e '
  const Database = require("better-sqlite3");
  const db = new Database("/database/bookroom.sqlite", { readonly: true });
  db.backup("/tmp/backup-tmp.sqlite").then(() => {
    db.close();
    process.exit(0);
  }).catch((err) => { console.error(err); process.exit(1); });
'
docker compose -f "$COMPOSE_FILE" cp app:/tmp/backup-tmp.sqlite "$BACKUP_FILE"
docker compose -f "$COMPOSE_FILE" exec -T app rm -f /tmp/backup-tmp.sqlite

gzip -f "$BACKUP_FILE"
find "$BACKUP_DIR" -name 'bookroom-*.sqlite.gz' -type f -mtime "+${RETENTION_DAYS}" -delete

# Run app-level maintenance & profile cache refresh if compiled script exists
docker compose -f "$COMPOSE_FILE" exec -T app sh -lc \
  'if [ -f dist-scripts/maintenance.js ]; then node dist-scripts/maintenance.js; fi' || true
