#!/usr/bin/env bash
# Stage 4C item 1: the ONLY build that enables the `e2e-test-hooks`
# Cargo feature and the matching `VITE_E2E` frontend flag — both are off
# by default (see crates/nikti-app/Cargo.toml and src/vite-env.d.ts), so
# a normal `cargo build`/`cargo tauri build` or `npm run build` never
# compiles in or calls `e2e_test_only_import_path`. Run this instead of
# plain `cargo tauri build --debug` before any `src/e2e/*.mjs` script.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

export NVM_DIR="${NVM_DIR:-$HOME/.nvm}"
if [ -s "$NVM_DIR/nvm.sh" ]; then
  # shellcheck source=/dev/null
  . "$NVM_DIR/nvm.sh"
  nvm use default >/dev/null
fi

# `VITE_E2E` is read at frontend *build* time (`import.meta.env.VITE_E2E`
# is inlined by Vite, not read at runtime) — exporting it here so the
# `beforeBuildCommand` (`npm run build`, spawned by the Tauri CLI below)
# inherits it.
export VITE_E2E=true

cd "$ROOT_DIR/crates/nikti-app"
exec "$ROOT_DIR/src/node_modules/.bin/tauri" build --debug --features e2e-test-hooks
