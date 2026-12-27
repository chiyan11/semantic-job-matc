#!/usr/bin/env bash
# Apply pending migrations to the same database as the server.
set -euo pipefail

cd "$(dirname "$0")/.."
if [[ -z "${DATABASE_URL:-}" && -f .env ]]; then
  # Treat .env as data. Never execute credentials or other shell expressions.
  DATABASE_URL="$(sed -nE 's/^[[:space:]]*(export[[:space:]]+)?DATABASE_URL[[:space:]]*=[[:space:]]*([^[:space:]]+)[[:space:]]*$/\2/p' .env)"
  case "$DATABASE_URL" in
    \"*\") DATABASE_URL="${DATABASE_URL:1:-1}" ;;
    \'*\') DATABASE_URL="${DATABASE_URL:1:-1}" ;;
  esac
  if [[ -z "$DATABASE_URL" || "$DATABASE_URL" == *'$'* || "$DATABASE_URL" == *$'\n'* ]]; then
    echo 'Expected one literal DATABASE_URL in .env. For complex values, export DATABASE_URL explicitly.' >&2
    exit 1
  fi
fi

export GOOSE_DRIVER=postgres
export GOOSE_DBSTRING="${DATABASE_URL:-postgres://postgres@localhost:5432/jobmatc?sslmode=disable}"
exec goose-db -env none -dir server/migrations up
