#!/usr/bin/env bash
# Restores a backup made by backup.sh into an EMPTY database.
#
#   DB_HOST=... DB_PORT=5432 DB_NAME=studyhaven_restored DB_USER=studyhaven DB_PASSWORD=... ./scripts/restore.sh <backup-file>
#
# It refuses to restore into a database that already has tables, so a live database is never overwritten by accident.
# To replace a live database: stop the backend, create a new empty database, restore into it, point DB_NAME at it, start the backend.
set -euo pipefail

FILE="${1:?Usage: restore.sh <backup-file>}"
[ -f "$FILE" ] || { echo "Backup file not found: $FILE" >&2; exit 1; }
export PGHOST="${DB_HOST:-localhost}" PGPORT="${DB_PORT:-5432}" PGUSER="${DB_USER:-studyhaven}" PGPASSWORD="${DB_PASSWORD:-}"
NAME="${DB_NAME:?Set DB_NAME to the empty database to restore into}"
PG_BIN="${PG_BIN:-}"; [ -n "$PG_BIN" ] && PATH="$PG_BIN:$PATH"

command -v pg_restore >/dev/null || { echo "pg_restore not found. Install the PostgreSQL client tools or set PG_BIN." >&2; exit 1; }
TABLES="$(psql --dbname="$NAME" -Atc "select count(*) from information_schema.tables where table_schema = 'public'")"
[ "$TABLES" = "0" ] || { echo "Database '$NAME' is not empty ($TABLES tables). Restore into a new, empty database." >&2; exit 1; }

pg_restore --no-owner --no-privileges --exit-on-error --dbname="$NAME" "$FILE"
echo "Restored $FILE into $NAME ($(psql --dbname="$NAME" -Atc "select count(*) from information_schema.tables where table_schema = 'public'") tables)."
