#!/usr/bin/env bash
# Build directly into the Go embed directory, without merging stale assets.
set -euo pipefail

cd "$(dirname "$0")/../web"
npm run build -- --outDir ../server/internal/webui/dist --emptyOutDir
test -s ../server/internal/webui/dist/index.html
