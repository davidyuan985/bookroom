#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
. ./deploy/offline-common.sh
mkdir -p .backups/db
stamp=$(date -u +%Y%m%dT%H%M%SZ)
target=".backups/db/$stamp.sqlite"
if [ -e "$target" ]; then printf 'Backup already exists: %s\n' "$target" >&2; exit 1; fi
partial="$target.partial"
docker compose run --rm -T --no-deps --entrypoint node tools deploy/sqlite-backup.mjs database > "$partial"
mv "$partial" "$target"
partial=
# Only this script's timestamped SQLite snapshots are subject to retention.
# Legacy PostgreSQL dumps are never removed.
find .backups/db -maxdepth 1 -type f -name '????????T??????Z.sqlite' -mtime +6 -delete
printf 'Database backup: %s\n' "$target"
