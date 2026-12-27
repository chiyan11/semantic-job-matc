#!/bin/sh
set -eu

export GOOSE_DRIVER=postgres
export GOOSE_DBSTRING="${DATABASE_URL:?DATABASE_URL is required}"
/app/goose -env none -dir /app/migrations up
unset GOOSE_DRIVER GOOSE_DBSTRING
exec /app/server
