// QA Round 3, N4: regression test for the Tauri window's configured
// minimum size. 480x480 is the measured floor (see docs/screenshots/
// qa-fixes/ for the 8-screen evidence set this round produced) below
// which real content — not a layout bug — starts exceeding available
// space (e.g. the Table Repository Toolbar's "Open Analysis Ruleset
// Manager" button, which doesn't wrap). Reads the real config file, not
// a hand-maintained duplicate, so it fails the moment the two drift.
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { describe, expect, it } from "vitest";

const TAURI_CONF = join(__dirname, "..", "..", "crates", "nikti-app", "tauri.conf.json");
const MEASURED_MIN_WIDTH = 480;
const MEASURED_MIN_HEIGHT = 480;

function firstWindowConfig(): { minWidth?: number; minHeight?: number } {
  const config = JSON.parse(readFileSync(TAURI_CONF, "utf-8"));
  return config.app.windows[0];
}

describe("Tauri window minimum size is configured and at least the measured floor", () => {
  it("tauri.conf.json's first window declares minWidth/minHeight at all", () => {
    const win = firstWindowConfig();
    expect(win.minWidth).toBeDefined();
    expect(win.minHeight).toBeDefined();
  });

  it("minWidth is at least the measured smallest clean width (480px)", () => {
    const win = firstWindowConfig();
    expect(win.minWidth).toBeGreaterThanOrEqual(MEASURED_MIN_WIDTH);
  });

  it("minHeight is at least the measured smallest clean height (480px)", () => {
    const win = firstWindowConfig();
    expect(win.minHeight).toBeGreaterThanOrEqual(MEASURED_MIN_HEIGHT);
  });
});
