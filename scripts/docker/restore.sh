#!/bin/sh
# Loads a backup made by backup-loop.sh (or backup.bat) into the running database, REPLACING all data.
# From the project folder on the host:
#   docker compose stop app
#   docker compose run --rm --no-deps --entrypoint /scripts/restore.sh backup [file.dump]      (no file = newest)
#   docker compose up -d app
# Connection comes from the standard PGHOST / PGPORT / PGUSER / PGPASSWORD / PGDATABASE env vars.
set -eu

BACKUP_DIR="${BACKUP_DIR:-/backups}"
UPLOADS_DIR="${UPLOADS_DIR:-/app/data/uploads}"

file="${1:-}"
if [ -z "$file" ]; then
  file="$(ls -1t "$BACKUP_DIR"/todolist-*.dump 2>/dev/null | head -n 1 || true)"
fi
if [ -z "$file" ] || [ ! -f "$file" ]; then
  echo "No backup file found in $BACKUP_DIR - copy the .dump there first or pass its path." >&2
  exit 1
fi

zipfile="${file%.dump}-files.zip"
echo "Backup file : $file"
[ -f "$zipfile" ] && echo "Attachments : $zipfile"
echo "Database    : $PGDATABASE on $PGHOST:$PGPORT"
echo ">>> All current data in this database will be REPLACED by the backup."

# The running app holds connections; end them so the schema can be dropped.
psql -d "$PGDATABASE" -q -v ON_ERROR_STOP=1 \
  -c "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = current_database() AND pid <> pg_backend_pid();"
psql -d "$PGDATABASE" -q -v ON_ERROR_STOP=1 \
  -c "SET client_min_messages = warning; DROP SCHEMA IF EXISTS public CASCADE; CREATE SCHEMA public;"

echo "Restoring the backup…"
pg_restore -d "$PGDATABASE" --no-owner --no-privileges --exit-on-error "$file"

if [ -f "$zipfile" ]; then
  echo "Restoring the attached files…"
  rm -rf "${UPLOADS_DIR:?}/"* 2>/dev/null || true
  unzip -q -o "$zipfile" -d "$UPLOADS_DIR"
else
  echo "This backup has no attached-files zip: files already in $UPLOADS_DIR stay"
  echo "(ones the restored data does not use are removed when the app starts)."
fi

echo
echo "Done. If this app version is newer than the backup, apply the extra schema changes:"
echo "  docker compose run --rm migrate"
echo "Then start the app:  docker compose up -d app"
