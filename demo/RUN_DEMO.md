# Running the Nikti Demo Build

Exact commands, run from a clean checkout and verified end to end: a
normal release binary with no E2E test hooks compiled in, confirmed by
`strings target/release/nikti-app | grep -c e2e_test_only_import_path`
printing `0`.

All paths below are relative to the repo root.

## 1. Install dependencies

The frontend is its own npm project under `src/`; there is no root
`package.json`. The system-default `node` on this machine is too old
for `@tauri-apps/cli`/`vite` — activate Node ≥20 via `nvm` first, the
same way `dev.sh` and `e2e-build.sh` already do. (`src/package.json`'s
own `engines.node` field states this same `>=20` requirement — on the
default Node 12, `npx vitest run` fails outright, not just slowly.)

```bash
export NVM_DIR="$HOME/.nvm"
[ -s "$NVM_DIR/nvm.sh" ] && . "$NVM_DIR/nvm.sh"
nvm use default            # resolves to a modern Node (verified: v24.18.0)

npm --prefix src install
```

Rust dependencies (the `crates/nikti-core` and `crates/nikti-app`
workspace) are fetched automatically by `cargo`/`tauri` in step 2 — no
separate install step.

## 2. Build the frontend, then the normal release binary

**Order matters, and it is not automatic if you skip the explicit
frontend step:** a plain `cargo build --release` does not notice a
frontend-only change at all. Verified directly — editing `src/dist`
and re-running `cargo build --release -p nikti-app` with no Rust source
change produced a byte-identical binary (same md5sum), i.e. Cargo does
not treat `src/dist` as a build input on its own. Always run the
frontend build yourself, immediately before the Rust build, in the same
session:

```bash
npm --prefix src run build      # tsc + vite build -> src/dist (fresh)

cd crates/nikti-app
../../src/node_modules/.bin/tauri build
cd ../..
```

`tauri build` defaults to a release profile and, unlike plain `cargo
build`, re-runs `beforeBuildCommand` (`npm --prefix ../src run build`)
itself on every invocation — confirmed in its verbose output
(`Running [tauri_cli::helpers] beforeBuildCommand ...`) — so it also
rebuilds the frontend for you. Running the frontend build explicitly
first, as above, is still the one to rely on: it makes the freshness
step visible and makes the two-step order a guarantee rather than an
implementation detail of the CLI.

This is the **normal** build: no `--features e2e-test-hooks` and no
`VITE_E2E` set (those only come from `e2e-build.sh`, used for WebDriver
testing — never for the demo). `bundle.active` is `false` in
`crates/nikti-app/tauri.conf.json`, so `tauri build` does not attempt
any OS packaging step; no extra flag is needed.

Verify no E2E hooks are present:

```bash
strings target/release/nikti-app | grep -c e2e_test_only_import_path
# -> 0
```

## 3. Launch it

```bash
./target/release/nikti-app
```

## 4. Start from a clean state

Every repository the UI reads from (Tables, Reports, Projects,
Datasets, Validation/Analysis Rulesets, Recipes, Table Event Logs,
Project Operation Logs) is an in-memory store (`InMemory*` in
`crates/nikti-app/src/main.rs`) that is recreated empty on process
start — **just restart the binary** for a clean demo state; the seeded
Validation and Analysis Rulesets reappear automatically. No file to
delete for this.

One real exception, not surfaced in the UI's own wording: imported
Table/Dataset **content bytes** (as opposed to their metadata) are
written as real Parquet files to disk, content-addressed, under the OS
app-data directory — confirmed present at `~/.local/share/com.nikti.app/content_store`
and `~/.local/share/com.nikti.app/detail_store` on this machine (Linux;
the identifier is `com.nikti.app` per `tauri.conf.json`). Restarting the
app does not touch these. They never affect what the UI shows (a fresh
in-memory Table Repository has nothing referencing them until you
re-import), so this is irrelevant for a normal demo restart. If you
specifically want a byte-for-byte fresh disk too, remove that directory
before launching:

```bash
rm -rf ~/.local/share/com.nikti.app
```

## 5. Where the binary lands

```
target/release/nikti-app
```

at the repo root (the Cargo workspace root), not under `crates/nikti-app/`.
