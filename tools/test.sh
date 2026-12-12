#!/bin/sh
# Runs the unit tests with Node 20+. Uses docker (node:20-slim) when node is not installed.
cd "$(dirname "$0")/.." || exit 1
if command -v node >/dev/null 2>&1; then
  exec node --test test/unit/
else
  exec docker run --rm -v "$PWD":/w -w /w node:20-slim node --test test/unit/
fi
