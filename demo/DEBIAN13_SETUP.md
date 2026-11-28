# Setting up and running Nikti on Debian 13

This is a handoff guide for building and running the Nikti demo build on
a Debian 13 ("trixie") laptop, from a clean machine with nothing but
Debian itself installed. Every command below is the Debian/Ubuntu
equivalent of what was actually run and verified while preparing this
branch (see `demo/RUN_DEMO.md` for the original, tested command
sequence this guide follows).

Nikti is a desktop app (Tauri: Rust backend + a small web-based UI,
packaged as one native window) — there is nothing to install from an
app store; you build it from source, once, and then just run the one
resulting program.

## 1. Requirements

### 1a. System packages (apt)

Open a terminal and run:

```bash
sudo apt update
sudo apt install -y \
  git curl wget file build-essential pkg-config \
  libwebkit2gtk-4.1-dev \
  libgtk-3-dev \
  libayatana-appindicator3-dev \
  librsvg2-dev \
  libxdo-dev \
  libssl-dev
```

These are the standard Linux prerequisites for a Tauri v2 app (the UI
toolkit it embeds): `libwebkit2gtk-4.1-dev` is the actual browser engine
the window renders with, `libgtk-3-dev` is the native window/widget
toolkit, and the rest are supporting libraries it links against. Debian
13 ships the "4.1" variant of webkit2gtk needed here (older Debian/Ubuntu
releases only had an incompatible "4.0" build).

### 1b. Rust (via rustup)

```bash
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
# pick option 1 (default installation) when prompted
source "$HOME/.cargo/env"

rustc --version   # sanity check — any current stable Rust works
cargo --version
```

### 1c. Node.js (via nvm)

The project's frontend needs Node 20 or newer. Debian 13's own `nodejs`
package may be older than that, so install Node via `nvm` instead —
this is also exactly how this project's own build scripts (`dev.sh`,
`e2e-build.sh`) expect Node to be available:

```bash
curl -o- https://raw.githubusercontent.com/nvm-sh/nvm/v0.40.1/install.sh | bash
# close and reopen the terminal, then:
nvm install --lts
nvm use --lts

node --version   # sanity check — should print v20.x or newer
npm --version
```

### 1d. What you do *not* need to install

No Docker, no database server, no Python (a Python "sidecar" exists in
the codebase for one specific future feature, but nothing in the normal
build or run path needs it). No GPU drivers beyond whatever Debian
already ships — the app is a normal desktop window, not a 3D app.

### 1e. Disk space and time, honestly

Budget **at least ~10 GB of free disk space** (Rust toolchain + the
Cargo package cache + the compiled build output) and expect the
**first** build to take a while — compiling the whole Rust workspace
from scratch took about 12 minutes on an 8-core/32 GB machine while
testing this; a modest laptop will likely take longer. This only
happens once; nothing needs recompiling after that unless the source
code itself changes.

## 2. How to use the GitHub repo

The repository is public: **https://github.com/b-himaja/nikti_v1**

```bash
git clone https://github.com/b-himaja/nikti_v1.git
cd nikti_v1
git checkout ui-refine
```

A few things worth knowing before you click around in it:

- **Use the `ui-refine` branch, not `main`.** `main` is an older,
  earlier-stage snapshot. `ui-refine` is the current, visually
  polished build (the one this guide and `demo/RUN_DEMO.md` were
  written against) — it has not been merged into `main` yet (that is a
  deliberate, standing project rule: only the project owner merges to
  `main`), so you have to check it out explicitly as shown above.
- There's a tag, `demo-candidate-3`, marking the exact commit
  `ui-refine` was built on top of — you don't need to check this out
  separately, it's just there as a fixed reference point in the
  history if you ever want to diff against it.
- You don't need a GitHub account, write access, or to push/commit
  anything to use this — cloning is read-only and the steps below never
  touch the remote repo.
- Everything referenced below (`demo/RUN_DEMO.md`, `demo/DEMO_SCRIPT.md`,
  `demo/orders_messy.csv`) is already inside the clone once you've
  checked out `ui-refine`.

## 3. How to build and run it

This is the condensed version of the exact, tested steps in
`demo/RUN_DEMO.md` (read that file for the full detail and the
reasoning behind the ordering). From the repo root, with `ui-refine`
checked out:

```bash
# 1. install the frontend's own dependencies
npm --prefix src install

# 2. build the frontend, THEN the Rust release binary — in that order.
#    (Building the Rust side alone, without this step, can silently
#    package an out-of-date UI — always do this first.)
npm --prefix src run build
cd crates/nikti-app
../../src/node_modules/.bin/tauri build
cd ../..

# 3. run it
./target/release/nikti-app
```

The app opens as a normal desktop window. A status line at the top of
the screen says the data is in-memory and resets whenever the app is
restarted — that's expected: every demo run starts clean automatically,
just by relaunching the program. (If you want a one-sentence guided
walkthrough of what to click once it's open, see `demo/DEMO_SCRIPT.md`
— it also points at `demo/orders_messy.csv`, a ready-made sample file
to import.)

If you ever need to rebuild after pulling new changes, just re-run step
2 (step 1 only needs re-running if `src/package.json` itself changed).
