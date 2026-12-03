#!/bin/sh
# Run on the server over SSH. stdout is a binary tar stream; logs go to stderr.
set -eu
cd "$(dirname "$0")/.."
. ./deploy/offline-common.sh
# Snapshot space is proportional to the database only; attachments stream once.
docker compose run --rm -T --no-deps --entrypoint node tools deploy/sqlite-backup.mjs export
