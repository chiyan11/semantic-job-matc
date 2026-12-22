#!/usr/bin/env bash
# Stop the local portable PostgreSQL 16 instance.
set -euo pipefail

PGROOT="${PGROOT:-$HOME/.local/pg16/pgsql}"
PGDATA_DIR="${PGDATA:-$HOME/.local/pg16/data}"

"$PGROOT/bin/pg_ctl.exe" -D "$PGDATA_DIR" -m fast -w stop
