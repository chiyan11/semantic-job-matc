#!/usr/bin/env bash
# Start the local portable PostgreSQL 16 (with pgvector) instance.
set -euo pipefail

PGROOT="${PGROOT:-$HOME/.local/pg16/pgsql}"
PGDATA_DIR="${PGDATA:-$HOME/.local/pg16/data}"
LOG_FILE="${PGLOG:-$HOME/.local/pg16/server.log}"

if [ ! -x "$PGROOT/bin/pg_ctl.exe" ]; then
  echo "PostgreSQL binaries not found at $PGROOT/bin/pg_ctl.exe" >&2
  exit 1
fi
if [ ! -d "$PGDATA_DIR" ]; then
  echo "Data directory not found at $PGDATA_DIR. Run initdb first (see README)." >&2
  exit 1
fi

"$PGROOT/bin/pg_ctl.exe" -D "$PGDATA_DIR" -l "$LOG_FILE" -o "-p 5432 -c listen_addresses=localhost" -w start
"$PGROOT/bin/pg_isready.exe" -h localhost -p 5432 -U postgres
