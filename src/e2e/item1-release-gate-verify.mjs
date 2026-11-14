// Stage 4C item 1 — proves the real, observable effect of the
// `e2e-test-hooks` Cargo feature gate against the actual release binary
// (target/release/nikti-app, built via `cargo build --release -p
// nikti-app`, the exact command the task asked for): a normal release
// build never registers `e2e_test_only_import_path` as a Tauri command
// at all, so invoking it from the frontend gets Tauri's own real
// "command not found" rejection — not a crash, not a silent `None`, a
// genuine unregistered-command error from the IPC layer itself.
//
// Uses `window.__TAURI_INTERNALS__.invoke` directly (the same low-level
// bridge `@tauri-apps/api/core`'s own `invoke()` calls internally,
// confirmed present in node_modules/@tauri-apps/api/core.js regardless
// of the `app.withGlobalTauri` setting) rather than the app's own
// `e2eTestOnlyImportPath()` wrapper, since that wrapper is itself gated
// behind `import.meta.env.VITE_E2E` and would never even attempt the
// call in a normal frontend bundle — this script needs to prove what
// happens on the *backend* side specifically, bypassing the frontend
// gate on purpose.
import { assert, startSession } from "./helpers.mjs";

async function main() {
  const { browser, teardown } = await startSession({ appBinary: "/home/sumit/nikti_v1/target/release/nikti-app" });
  try {
    await browser.$(`[data-testid="table.import"]`).waitForExist({ timeout: 15000 });
    console.log("Release build launched and rendered its real UI (proves this is a working app, not a broken binary).");

    const result = await browser.executeAsync((done) => {
      window.__TAURI_INTERNALS__.invoke("e2e_test_only_import_path")
        .then((value) => done({ resolved: true, value }))
        .catch((err) => done({ resolved: false, error: String(err?.message ?? err) }));
    });

    console.log("Real invoke() result against the release binary:", JSON.stringify(result));
    assert(result.resolved === false, "expected the release build to reject this call — it must not be registered at all");
    assert(/not found|unknown command|No such command|unhandled/i.test(result.error), `expected a command-not-found-shaped error, got: "${result.error}"`);
    console.log("\nITEM 1 RELEASE GATE VERIFICATION: PASSED — e2e_test_only_import_path is unreachable from the real release build.");
  } finally {
    await teardown();
  }
}

main().catch((err) => {
  console.error("ITEM 1 RELEASE GATE VERIFICATION FAILED:", err);
  process.exitCode = 1;
});
