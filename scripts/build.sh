#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
node scripts/check-config.mjs
rm -rf dist
mkdir -p dist/server dist/.openai
FOLDED_STAMP=$(node scripts/runtime-fingerprint.mjs)
node_modules/.bin/esbuild worker/app.js --define:__INBOX_RUNTIME_STAMP__="\"$FOLDED_STAMP\"" --bundle --platform=browser --format=iife --minify --outfile=dist/app.bundle.txt
node_modules/.bin/esbuild worker/index.js --define:__INBOX_RUNTIME_STAMP__="\"$FOLDED_STAMP\"" --bundle --platform=browser --conditions=workerd --format=esm --minify --loader:.css=text --loader:.js=js --loader:.txt=text --outfile=dist/server/index.js
rm dist/app.bundle.txt
cp .openai/hosting.json dist/.openai/hosting.json

cp -r drizzle dist/drizzle
