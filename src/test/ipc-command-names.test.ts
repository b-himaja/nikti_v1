// Stage 2A item 3: regression test for the exact bug class that let
// `generateComparison` call `invoke("generate_comparison", ...)` against a
// backend registered as `generate_comparison_report` — a typo that would
// only ever surface at runtime, as a Tauri "command not found" error, the
// first time someone actually clicked the feature. This scans the real
// source text of both sides of the IPC boundary (never a hand-maintained
// duplicate list, which could drift from either file independently) and
// fails the build the moment they disagree again.

import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const MAIN_RS = join(__dirname, "..", "..", "crates", "nikti-app", "src", "main.rs");
const IPC_TS = join(__dirname, "..", "utils", "ipc.ts");

function registeredCommandNames(): string[] {
  const source = readFileSync(MAIN_RS, "utf-8");
  const start = source.indexOf("tauri::generate_handler![");
  const end = source.indexOf("])", start);
  const block = source.slice(start, end);
  return [...block.matchAll(/ipc_commands::(\w+)/g)].map((m) => m[1]);
}

function invokedCommandNames(): string[] {
  const source = readFileSync(IPC_TS, "utf-8");
  return [...source.matchAll(/invoke\(\s*"([a-zA-Z0-9_]+)"/g)].map((m) => m[1]);
}

describe("every invoke(\"...\") name in ipc.ts matches a real registered Tauri command", () => {
  it("main.rs's invoke_handler list is non-trivial (sanity check the scan found the real block)", () => {
    expect(registeredCommandNames().length).toBeGreaterThanOrEqual(40);
  });

  it("ipc.ts calls at least as many distinct commands as this scan expects (sanity check it found real invoke() calls)", () => {
    expect(new Set(invokedCommandNames()).size).toBeGreaterThanOrEqual(40);
  });

  it("every command name ipc.ts invokes is one main.rs actually registers", () => {
    const registered = new Set(registeredCommandNames());
    const invoked = invokedCommandNames();
    const unregistered = [...new Set(invoked)].filter((name) => !registered.has(name));
    expect(unregistered, "these ipc.ts invoke() names have no matching registered Tauri command — they would fail at runtime with \"command not found\"").toEqual([]);
  });
});
