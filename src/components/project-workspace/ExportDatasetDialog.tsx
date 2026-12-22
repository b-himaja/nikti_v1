import { useEffect, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { exportDatasetAsTable } from "../../utils/ipc";
import type { Dataset, Table } from "../../utils/ipc";
import { Button, Notice, fieldControlClass, IdChip, usePendingGuard } from "../ui";

interface Props {
  dataset: Dataset;
  onClose: () => void;
}

const FOCUSABLE_SELECTOR = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

// `export_dataset_as_table` calls the same real, content-addressed
// registration path as CSV import (`table_workspace::
// register_content_as_table`), so exporting identical content twice
// dedupes to the same underlying Parquet file. This dialog shows
// exactly the real Table the command returns — id and
// table_data_ref.data_fingerprint — so a second export of unchanged
// content visibly returns the SAME table_id/fingerprint, never implying
// a second independent Table was created.
//
// QA Round 1, F13: this already had `role="dialog"`, but nothing made
// it behave like one — no focus moved in on open, no focus trap, no
// Escape, no focus restored on close, and no overlay, so it rendered
// inline wherever its parent happened to place it and could go
// unnoticed if the page was scrolled elsewhere. Real modal mechanics
// added below; none of the existing fields/Confirm/Cancel/error/
// success behavior changed.
export function ExportDatasetDialog({ dataset, onClose }: Props) {
  const [tableName, setTableName] = useState(dataset.name);
  const [result, setResult] = useState<Table | null>(null);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const triggerElement = useRef<HTMLElement | null>(null);
  // QA Round 2, R1: same guard pattern — a rapid double-click on Export
  // would otherwise fire two real `export_dataset_as_table` calls.
  const { busy, guard } = usePendingGuard();

  useEffect(() => {
    triggerElement.current = document.activeElement as HTMLElement | null;
    dialogRef.current?.querySelector<HTMLElement>(FOCUSABLE_SELECTOR)?.focus();
    return () => {
      // Deferred, not called synchronously here: this cleanup runs
      // before React actually removes the dialog's DOM nodes, and once
      // it does, the browser's own "the focused element was just
      // removed" behavior resets focus to <body> — which would
      // silently undo a synchronous `.focus()` call made right here.
      // Deferring past that lets this restoration win instead (found
      // via a real failing test, not assumed).
      const toFocus = triggerElement.current;
      setTimeout(() => toFocus?.focus(), 0);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "Escape") {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== "Tab") return;
    const focusable = dialogRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    if (!focusable || focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  async function handleExport() {
    setError(null);
    await guard(async () => {
      try {
        const table = await exportDatasetAsTable(dataset.id, tableName);
        setResult(table);
      } catch (err) {
        setError(String(err));
      }
    });
  }

  return (
    <div className="ui-dialog-overlay">
      <div role="dialog" aria-modal="true" aria-label="Export Dataset as Table" className="ui-dialog" ref={dialogRef} onKeyDown={handleKeyDown}>
        <h2>Export Dataset as Table</h2>
        <label>
          Table name
          <input className={fieldControlClass} aria-label="table_name for dataset.export_as_table" value={tableName} onChange={(e) => setTableName(e.target.value)} />
        </label>
        <Button testId="dataset.export_as_table" variant="primary" disabled={!tableName || busy} onClick={handleExport}>
          Export
        </Button>
        <Button variant="quiet" onClick={onClose}>
          Close
        </Button>

        {error && <Notice kind="error">{error}</Notice>}

        {result && (
          <dl aria-label="Exported Table">
            <dt>Table</dt>
            <dd>
              <IdChip value={result.id} label="id" />
            </dd>
            <dt>Content fingerprint</dt>
            <dd>
              <IdChip value={result.table_data_ref.data_fingerprint} />
            </dd>
          </dl>
        )}
      </div>
    </div>
  );
}
