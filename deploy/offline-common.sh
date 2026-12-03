#!/bin/sh
# Sourced by offline scripts after changing to the project root.
# The host lock serializes our backup/restore scripts; do not run other writers.
umask 077
mkdir -p .backups
lock=.backups/sqlite-maintenance.lock
if ! mkdir "$lock" 2>/dev/null; then
  printf 'Another offline operation holds %s. Verify it has exited before removing a stale lock.\n' "$lock" >&2
  exit 1
fi
app_was_running=0
partial=
offline_cleanup() {
  result=$?
  trap - EXIT HUP INT TERM
  if [ -n "$partial" ]; then rm -f "$partial"; fi
  if [ "$app_was_running" = 1 ]; then
    if ! docker compose start app >&2; then
      printf 'Failed to resume app; start it manually after inspection.\n' >&2
      result=1
    fi
  fi
  rmdir "$lock" || result=1
  exit "$result"
}
trap offline_cleanup EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
running=$(docker compose ps --services --status running)
if printf '%s\n' "$running" | grep -qx app; then
  app_was_running=1
  docker compose stop --timeout 30 app >&2
fi
