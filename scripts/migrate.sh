#!/usr/bin/env bash
# Apply all pending goose migrations to the local database.
set -euo pipefail

cd "$(dirname "$0")/.."
DATABASE_URL="${DATABASE_URL:-postgres://postgres@localhost:5432/jobmatc?sslmode=disable}"

goose-db -dir server/migrations postgres "$DATABASE_URL" up
