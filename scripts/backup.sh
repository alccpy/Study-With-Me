#!/usr/bin/env bash
# Backs up the Study Haven database to a compressed, restorable file (pg_dump custom format).
#
#   DB_HOST=... DB_PORT=5432 DB_NAME=studyhaven DB_USER=studyhaven DB_PASSWORD=... ./scripts/backup.sh [backup-dir]
#
# Writes <backup-dir>/studyhaven-YYYYmmdd-HHMMSS.dump (default dir: ./backups), checks that the file can be read back,
# and deletes dumps older than KEEP_DAYS (default 14). The password comes from the environment and is never written to disk.
set -euo pipefail

DIR="${1:-./backups}"
KEEP_DAYS="${KEEP_DAYS:-14}"
export PGHOST="${DB_HOST:-localhost}" PGPORT="${DB_PORT:-5432}" PGUSER="${DB_USER:-studyhaven}" PGPASSWORD="${DB_PASSWORD:-}"
NAME="${DB_NAME:-studyhaven}"
PG_BIN="${PG_BIN:-}"; [ -n "$PG_BIN" ] && PATH="$PG_BIN:$PATH"

command -v pg_dump >/dev/null || { echo "pg_dump not found. Install the PostgreSQL client tools or set PG_BIN." >&2; exit 1; }
mkdir -p "$DIR"
umask 077                                    # backups hold personal data: owner-only
FILE="$DIR/studyhaven-$(date +%Y%m%d-%H%M%S).dump"

pg_dump --format=custom --no-owner --no-privileges --dbname="$NAME" --file="$FILE.partial"
pg_restore --list "$FILE.partial" >/dev/null   # fails if the file is not a readable archive
mv "$FILE.partial" "$FILE"
find "$DIR" -name 'studyhaven-*.dump' -mtime +"$KEEP_DAYS" -delete
echo "Backup written: $FILE ($(du -h "$FILE" | cut -f1))"
