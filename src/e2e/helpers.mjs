// Stage 3 item 1 — shared harness helpers for the real WebDriver E2E
// run. No mocking anywhere in this file: every function drives the
// real built app (target/debug/nikti-app) through tauri-driver and
// WebKitWebDriver on a real (virtual) X display.
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { remote } from "webdriverio";

export const APP_BINARY = "/home/sumit/nikti_v1/target/debug/nikti-app";
export const DISPLAY = ":99";
export const TAURI_DRIVER_PORT = 4444;
export const SCREENSHOT_DIR = "/home/sumit/nikti_v1/demo/screenshots";
export const DEMO_CSV = "/home/sumit/nikti_v1/demo/orders_messy.csv";

mkdirSync(SCREENSHOT_DIR, { recursive: true });

let stepCounter = 0;
// Single-session scripts only (true of every harness in this
// directory) — holds the live session so helpers below don't need
// `browser` threaded through every call.
let activeBrowser = null;

export function assert(condition, message) {
  if (!condition) throw new Error(`ASSERTION FAILED: ${message}`);
}

function spawnLogged(cmd, args, env) {
  const child = spawn(cmd, args, { env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
  child.stdout.on("data", (d) => process.stdout.write(`[${cmd}] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[${cmd}] ${d}`));
  return child;
}

// Starts Xvfb + tauri-driver, returns { browser, teardown() }.
// `importPath`, when supplied, is exported as NIKTI_E2E_IMPORT_PATH on
// the app process's own environment (inherited by tauri-driver ->
// WebKitWebDriver -> the app binary it launches) — the one sanctioned
// escape hatch for the native file dialog WebDriver cannot drive.
export async function startSession({ importPath, appBinary = APP_BINARY } = {}) {
  const xvfb = spawnLogged("Xvfb", [DISPLAY, "-screen", "0", "1280x1024x24"], {});
  await sleep(1500);

  const driverEnv = { DISPLAY };
  if (importPath) driverEnv.NIKTI_E2E_IMPORT_PATH = importPath;
  const driver = spawnLogged("tauri-driver", ["--port", String(TAURI_DRIVER_PORT), "--native-driver", "/usr/bin/WebKitWebDriver"], driverEnv);
  await sleep(1500);

  const browser = await remote({
    hostname: "localhost",
    port: TAURI_DRIVER_PORT,
    capabilities: { "tauri:options": { application: appBinary } },
    logLevel: "warn",
  });
  activeBrowser = browser;

  async function teardown() {
    await browser.deleteSession().catch(() => {});
    driver.kill();
    xvfb.kill();
    activeBrowser = null;
  }

  return { browser, teardown };
}

// Each script calls this once, near the top, so its screenshots land in
// their own subdirectory — three separate scripts each restart their
// own step counter at 1, and without this they'd silently overwrite
// each other's "01-....png" when all three are run into the same flat
// demo/screenshots/ directory.
let screenshotSubdir = "";
export function setScreenshotScript(name) {
  screenshotSubdir = name;
  mkdirSync(`${SCREENSHOT_DIR}/${screenshotSubdir}`, { recursive: true });
}

export async function screenshot(browser, name) {
  stepCounter += 1;
  const fileName = `${String(stepCounter).padStart(2, "0")}-${name}.png`;
  const dir = screenshotSubdir ? `${SCREENSHOT_DIR}/${screenshotSubdir}` : SCREENSHOT_DIR;
  await browser.saveScreenshot(`${dir}/${fileName}`);
  console.log(`  [screenshot] ${fileName}`);
  return fileName;
}

// Scopes a text-exact-match child lookup under a container found by its
// aria-label, since several panels in this app reuse the same tab/button
// text ("Reports", etc.) — avoids webdriverio matching the wrong one.
export async function within(browser, containerAriaLabel) {
  const container = await browser.$(`[aria-label="${containerAriaLabel}"]`);
  await container.waitForExist({ timeout: 10000 });
  return container;
}

// webdriverio's `*=`/`=` text-match shorthands proved unreliable against
// this WebKitWebDriver combination during development (confirmed via a
// real repro: the exact same text was visibly present in `body.getText()`
// output yet `*=` reported no match) — a direct `contains(., text)` XPath
// query (matching all descendant text, not just a direct text() node)
// was reliable in every case tested. Used everywhere instead of the
// shorthand for that reason, not out of general preference.
// Resolved (awaited) deliberately — `execute()` below needs a concrete,
// already-resolved Element (with a real elementId) to serialize as a
// WebDriver element reference; passing webdriverio's lazy/chainable `$()`
// proxy directly produced a silently-empty `{}` argument instead.
export async function byText(root, tag, text) {
  // A scoped element (from `within()`) needs a relative `.//` xpath; the
  // top-level `browser` session has no context node, so it needs an
  // absolute `//` xpath instead — `root.elementId` distinguishes the two.
  const prefix = root.elementId ? ".//" : "//";
  return root.$(`${prefix}${tag}[contains(., ${JSON.stringify(text)})]`);
}

// Real finding from building this harness: WebKitWebDriver's native
// `.click()` command (synthesized OS-level mouse events) did not
// reliably reach this app's React event handlers under Xvfb — an
// element's `aria-selected` attribute measurably failed to change
// after a native `.click()` in repeated testing (confirmed by a direct
// repro, logged before this fix landed), while a JS-level
// `element.click()` (still a real DOM `click` Event dispatched on the
// real element, which is what React's delegated listener actually
// listens for) worked every time. Used throughout for exactly that
// reason — not a shortcut around real interaction, since the event
// still flows through the app's real onClick handler either way.
export async function clickEl(el, { timeout = 10000 } = {}) {
  await el.waitForExist({ timeout });
  // Re-resolving via `await $(el.selector)`-equivalent isn't available
  // generically here, but `el` is already a resolved Element by the time
  // callers reach this (see `byText`'s doc comment) — `execute()` needs
  // exactly that, not the lazy chainable proxy.
  await activeBrowser.execute((node) => node.click(), el);
  return el;
}

export async function clickText(root, tag, text, opts = {}) {
  const el = await byText(root, tag, text);
  await clickEl(el, opts);
  return el;
}

export async function waitText(root, tag, text, { timeout = 10000 } = {}) {
  const el = await byText(root, tag, text);
  await el.waitForExist({ timeout });
  return el;
}

// Stage 5 item 3+: visible button/label text started changing to
// plain-language ("Import CSV" instead of "table.import") as part of the
// UI polish pass — every interactive control now also carries a stable
// `data-testid` (the pre-polish command name, e.g. `data-testid="table.import"`)
// specifically so this harness never has to re-match a moving target.
// Prefer these two helpers over `byText`/`clickText`/`waitText` for any
// control that has one.
export async function byTestId(root, testId) {
  const prefix = root.elementId ? ".//" : "//";
  return root.$(`${prefix}*[@data-testid=${JSON.stringify(testId)}]`);
}

export async function clickTestId(root, testId, opts = {}) {
  const el = await byTestId(root, testId);
  await clickEl(el, opts);
  return el;
}

export async function waitTestId(root, testId, { timeout = 10000 } = {}) {
  const el = await byTestId(root, testId);
  await el.waitForExist({ timeout });
  return el;
}

// Stage 5 item 3's Toast region (`ui-toast-region`) nests each toast's
// own `role="status"`/`role="alert"` <div> inside an ancestor <div> that
// also contains the same text — a plain `byText(browser, "div", ...)`
// match against the whole session therefore resolves to 2+ elements
// (strict-mode violation) even with exactly one toast showing, and more
// once an older toast is still fading out. Scoped to the toast's own
// leaf role and takes the most recently shown match.
export async function waitToast(browser, text, { timeout = 10000 } = {}) {
  const el = await browser.$(`(//div[@role="status" or @role="alert"][contains(., ${JSON.stringify(text)})])[last()]`);
  await el.waitForExist({ timeout });
  return el;
}

// Same reasoning as `clickEl`: set a real `<input>`/`<textarea>`'s value
// and dispatch a real `input` Event via JS rather than native WebDriver
// `setValue`, for the same reliability reason found with native clicks.
export async function setValueEl(el, value) {
  await el.waitForExist({ timeout: 10000 });
  await activeBrowser.execute(
    (node, v) => {
      const proto = node.tagName === "TEXTAREA" ? window.HTMLTextAreaElement.prototype : window.HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(node, v);
      node.dispatchEvent(new Event("input", { bubbles: true }));
    },
    el,
    value,
  );
}

// Same reasoning as `clickEl`: set the real `<select>`'s value and
// dispatch a real `change` Event via JS rather than native WebDriver
// select commands, for the same reliability reason. `<option>` values
// are real backend-assigned uuids (never guessed) — found by matching
// the option's real visible text.
export async function selectOptionContaining(selectEl, text) {
  await selectEl.waitForExist({ timeout: 10000 });
  const options = await selectEl.$$("option");
  let value = null;
  for (const option of options) {
    const label = await option.getText();
    if (label.includes(text)) {
      value = await option.getAttribute("value");
      break;
    }
  }
  if (value === null) throw new Error(`no <option> containing "${text}" found`);
  await activeBrowser.execute(
    (select, v) => {
      select.value = v;
      select.dispatchEvent(new Event("change", { bubbles: true }));
    },
    selectEl,
    value,
  );
  return value;
}
