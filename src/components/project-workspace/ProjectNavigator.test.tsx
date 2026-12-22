import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeProject } from "../../test/fixtures";
import { ToastProvider } from "../ui";
import { ProjectNavigator } from "./ProjectNavigator";
import type { ComponentProps } from "react";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

// QA Round 1, F9: this component now calls `useToast()` (the new "New
// Project" action's error path) — same real ancestor every other caller
// of this component already provides via ProjectWorkspace.
function renderNavigator(props: ComponentProps<typeof ProjectNavigator>) {
  return render(
    <ToastProvider>
      <ProjectNavigator {...props} />
    </ToastProvider>,
  );
}

describe("ProjectNavigator", () => {
  it("dispatches list_projects and renders the real response, selecting a project calls onSelectProject", async () => {
    invokeMock.mockResolvedValueOnce([{ project_id: "p1", name: "Orders Project", dataset_count: 2, created_at: 1_000 }]);
    const onSelectProject = vi.fn();

    renderNavigator({ activeProjectId: null, project: null, activeDatasetId: null, activeDatasetName: null, onSelectProject });

    expect(invokeMock).toHaveBeenCalledWith("list_projects", {});
    const button = await screen.findByRole("button", { name: "Orders Project" });
    fireEvent.click(button);
    expect(onSelectProject).toHaveBeenCalledWith("p1", "Orders Project");
  });

  it("renders the open Project's real dataset_ids, never a second reconstructed list", () => {
    invokeMock.mockResolvedValueOnce([]);
    const project = makeProject({ dataset_ids: ["d1", "d2"] });

    renderNavigator({ activeProjectId: project.id, project, activeDatasetId: "d1", activeDatasetName: null, onSelectProject: () => {} });

    expect(screen.getByText("d1")).toBeInTheDocument();
    expect(screen.getByText("d2")).toBeInTheDocument();
  });

  // Stage 5b item 5: the active Dataset is the one id this component can
  // honestly show a real name for (see this file's own doc comment) —
  // every other id in the list still shows as a raw id.
  it("shows the active Dataset's real name instead of its raw id, leaving every other id as-is", () => {
    invokeMock.mockResolvedValueOnce([]);
    const project = makeProject({ dataset_ids: ["d1", "d2"] });

    renderNavigator({ activeProjectId: project.id, project, activeDatasetId: "d1", activeDatasetName: "Orders (deduped)", onSelectProject: () => {} });

    expect(screen.getByText("Orders (deduped)")).toBeInTheDocument();
    expect(screen.queryByText("d1")).not.toBeInTheDocument();
    expect(screen.getByText("d2")).toBeInTheDocument();
  });

  it("Stage 5b item 1: Recipe References and Supporting Objects are hidden rather than shown as dev-facing 'no command exists yet' text", () => {
    invokeMock.mockResolvedValueOnce([]);
    renderNavigator({ activeProjectId: null, project: null, activeDatasetId: null, activeDatasetName: null, onSelectProject: () => {} });

    expect(screen.queryByRole("heading", { name: "Recipe References" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Supporting Objects" })).not.toBeInTheDocument();
    expect(screen.queryByText(/no command exists/i)).not.toBeInTheDocument();
  });

  // QA Round 1, F9: the real, previously-unreachable create_project
  // command, with a real standalone entry point — not Table-scoped, not
  // a hardcoded name.
  it("project.create: typing a name and clicking New Project dispatches create_project and selects the real created Project", async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === "list_projects") return Promise.resolve([]);
      if (command === "create_project") return Promise.resolve({ id: "p-new", name: "Q4 Audit", created_at: 1_000, dataset_ids: [], operation_log: { entries: [] }, snapshots: [] });
      return Promise.resolve(undefined);
    });
    const onSelectProject = vi.fn();

    renderNavigator({ activeProjectId: null, project: null, activeDatasetId: null, activeDatasetName: null, onSelectProject });
    fireEvent.change(screen.getByLabelText("Name for project.create"), { target: { value: "Q4 Audit" } });
    fireEvent.click(screen.getByTestId("project.create"));

    expect(invokeMock).toHaveBeenCalledWith("create_project", { name: "Q4 Audit" });
    await screen.findByText('Created Project "Q4 Audit".');
    expect(onSelectProject).toHaveBeenCalledWith("p-new", "Q4 Audit");
  });

  it("project.create: a backend failure shows a visible error, never a silent no-op", async () => {
    invokeMock.mockImplementation((command: string) => {
      if (command === "list_projects") return Promise.resolve([]);
      if (command === "create_project") return Promise.reject(new Error("name already in use"));
      return Promise.resolve(undefined);
    });
    const onSelectProject = vi.fn();

    renderNavigator({ activeProjectId: null, project: null, activeDatasetId: null, activeDatasetName: null, onSelectProject });
    fireEvent.change(screen.getByLabelText("Name for project.create"), { target: { value: "Dup" } });
    fireEvent.click(screen.getByTestId("project.create"));

    expect(await screen.findByText(/name already in use/)).toBeInTheDocument();
    expect(onSelectProject).not.toHaveBeenCalled();
  });

  it("project.create is disabled until a name is entered", () => {
    invokeMock.mockResolvedValueOnce([]);
    renderNavigator({ activeProjectId: null, project: null, activeDatasetId: null, activeDatasetName: null, onSelectProject: () => {} });
    expect(screen.getByTestId("project.create")).toHaveProperty("disabled", true);
  });

  // QA Round 2, R1: this is the exact button the tester's original
  // "one click creates two Projects" report named. See Toolbar.test.tsx's
  // identical test on table.create_project_from_table for the full
  // explanation of why a rapid double-click (not the backend command)
  // was the real cause.
  it("project.create: a rapid double-click dispatches create_project exactly once, not twice", async () => {
    let resolveCreate!: (value: unknown) => void;
    invokeMock.mockImplementation((command: string) => {
      if (command === "list_projects") return Promise.resolve([]);
      if (command === "create_project") {
        return new Promise((resolve) => {
          resolveCreate = resolve;
        });
      }
      return Promise.resolve(undefined);
    });
    const onSelectProject = vi.fn();

    renderNavigator({ activeProjectId: null, project: null, activeDatasetId: null, activeDatasetName: null, onSelectProject });
    fireEvent.change(screen.getByLabelText("Name for project.create"), { target: { value: "Q4 Audit" } });
    const button = screen.getByTestId("project.create");
    fireEvent.click(button);
    fireEvent.click(button);

    resolveCreate({ id: "p-new", name: "Q4 Audit", created_at: 1_000, dataset_ids: [], operation_log: { entries: [] }, snapshots: [] });
    await screen.findByText('Created Project "Q4 Audit".');

    expect(invokeMock.mock.calls.filter(([command]) => command === "create_project")).toHaveLength(1);
  });
});
