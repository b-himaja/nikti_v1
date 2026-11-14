/// <reference types="vite/client" />

// Stage 4C item 1: `VITE_E2E` is the build-time flag `e2e-build.sh` sets
// (and only it) so a normal `npm run build` never enables the
// `e2e_test_only_import_path` escape hatch in `Toolbar.tsx`. Typed here
// so a typo in the flag name is a compile error, not a silent no-op.
interface ImportMetaEnv {
  readonly VITE_E2E?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
