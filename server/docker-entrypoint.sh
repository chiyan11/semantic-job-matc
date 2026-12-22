#!/bin/sh
set -e

/app/goose -dir /app/migrations postgres "$DATABASE_URL" up
exec /app/server
