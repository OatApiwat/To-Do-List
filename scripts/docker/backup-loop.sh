#!/bin/sh
# Backs up the database (pg_dump custom format) and the task attachment files to $BACKUP_DIR,
# on a loop every BACKUP_INTERVAL_SECONDS. Output matches backup.ps1 so restore.bat / restore.sh
# can use either machine's backups.
#   usage: backup-loop.sh [loop|once]     (default: loop)
# Connection comes from the standard PGHOST / PGPORT / PGUSER / PGPASSWORD / PGDATABASE env vars.
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
UPLOADS_DIR="${UPLOADS_DIR:-/app/data/uploads}"
INTERVAL="${BACKUP_INTERVAL_SECONDS:-86400}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"

backup_once() {
  stamp="$(date +%Y%m%d-%H%M)"
  dump="$BACKUP_DIR/todolist-$stamp.dump"
  mkdir -p "$BACKUP_DIR"
  echo "[$(date '+%Y-%m-%d %H:%M:%S')] pg_dump $PGDATABASE -> $dump"
  pg_dump -F c --no-owner --no-privileges -f "$dump"
  echo "    size: $(du -h "$dump" | cut -f1)"

  # Files attached to tasks live in the shared "uploads" volume; keep them next to the dump as -files.zip.
  if [ -d "$UPLOADS_DIR" ] && [ -n "$(ls -A "$UPLOADS_DIR" 2>/dev/null)" ]; then
    zip="$BACKUP_DIR/todolist-$stamp-files.zip"
    ( cd "$UPLOADS_DIR" && find . -maxdepth 1 -type f | zip -q "$zip" -@ )
    echo "    attached files -> $zip ($(du -h "$zip" | cut -f1))"
  else
    echo "    no attached files to back up"
  fi

  # Drop backups older than the retention window.
  find "$BACKUP_DIR" -maxdepth 1 -type f \
    \( -name 'todolist-*.dump' -o -name 'todolist-*-files.zip' \) \
    -mtime "+$RETENTION_DAYS" -print -delete | while read -r old; do
    echo "    pruned old backup: $old"
  done
}

case "${1:-loop}" in
  once)
    backup_once
    ;;
  loop)
    backup_once
    while :; do
      sleep "$INTERVAL"
      backup_once
    done
    ;;
  *)
    echo "usage: $0 [loop|once]" >&2
    exit 2
    ;;
esac
