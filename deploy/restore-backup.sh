#!/bin/sh
# Restore ONLY into a new deployment with empty SQLite and resource volumes.
set -eu
cd "$(dirname "$0")/.."
if [ "$#" != 1 ]; then printf 'Usage: sh deploy/restore-backup.sh /absolute/backup.tar\n' >&2; exit 2; fi
archive=$(realpath "$1")
if [ ! -f "$archive" ]; then printf 'Archive missing\n' >&2; exit 2; fi
case "$archive" in *:*) printf 'Archive path cannot contain a colon\n' >&2; exit 2 ;; esac
. ./deploy/offline-common.sh
# Root can read the private host backup. Fixed-path streaming extraction is done
# by our validator, never by tar. Ownership returns to the runtime user on success.
docker compose run --rm -T --no-deps --user 0:0 \
  -v "$archive:/restore/backup.tar:ro" --entrypoint sh tools -c \
  'node deploy/sqlite-backup.mjs restore /restore/backup.tar && chown -R node:node /database /data' >&2
printf 'Restored. The app returns to its prior running state; a new deployment stays stopped.\nVerify migrations, login, file hashes, discussions and private records before opening access.\n' >&2
