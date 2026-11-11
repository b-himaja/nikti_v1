import { EmptyState } from "../components/ui";

// Stage 5 item 2: the app shell's 4th nav area. A real cross-Project
// Report browser needs `commands::list_visible_reports` — already
// implemented and tested in nikti-core, but never wired to a Tauri
// `#[tauri::command]`/registered in main.rs (only `list_archived_reports`
// is). Stage 5's own rule is "no command changes — if a UI change needs
// one, stop and list it," so this screen states the real gap honestly
// (same discipline this codebase already uses for the Data Dictionary
// Service) rather than building a browser backed by the wrong list or
// by data fabricated on the frontend.
export function ReportsWorkspace() {
  return (
    <div>
      <h1>Reports</h1>
      <EmptyState
        title="Cross-Project Report browser not yet available"
        description="Reports are opened from where they were generated today — the Table Repository's Reports tab or a Project's Dataset Reports tab. A browser listing every Report across Projects needs list_visible_reports wired to a Tauri command (it already exists and is tested in the Rust command layer) — a backend change outside this stage's presentation-only scope."
      />
    </div>
  );
}
