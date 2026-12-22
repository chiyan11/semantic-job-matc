#!/usr/bin/env bash
# Build the React frontend and copy the bundle into the Go embed directory.
set -euo pipefail

cd "$(dirname "$0")/.."
cd web
npm run build
mkdir -p ../server/internal/webui/dist
rm -rf ../server/internal/webui/dist/*
cp -r dist/. ../server/internal/webui/dist/
echo "Frontend build copied to server/internal/webui/dist"
