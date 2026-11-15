import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeProject } from "../../test/fixtures";
import { ProjectNavigator } from "./ProjectNavigator";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("ProjectNavigator", () => {
  it("dispatches list_projects and renders the real response, selecting a project calls onSelectProject", async () => {
    invokeMock.mockResolvedValueOnce([{ project_id: "p1", name: "Orders Project", dataset_count: 2, created_at: 1_000 }]);
    const onSelectProject = vi.fn();

    render(<ProjectNavigator activeProjectId={null} project={null} activeDatasetId={null} activeDatasetName={null} onSelectProject={onSelectProject} />);

    expect(invokeMock).toHaveBeenCalledWith("list_projects", {});
    const button = await screen.findByRole("button", { name: "Orders Project" });
    fireEvent.click(button);
    expect(onSelectProject).toHaveBeenCalledWith("p1", "Orders Project");
  });

  it("renders the open Project's real dataset_ids, never a second reconstructed list", () => {
    invokeMock.mockResolvedValueOnce([]);
    const project = makeProject({ dataset_ids: ["d1", "d2"] });

    render(<ProjectNavigator activeProjectId={project.id} project={project} activeDatasetId="d1" activeDatasetName={null} onSelectProject={() => {}} />);

    expect(screen.getByText("d1")).toBeInTheDocument();
    expect(screen.getByText("d2")).toBeInTheDocument();
  });

  // Stage 5b item 5: the active Dataset is the one id this component can
  // honestly show a real name for (see this file's own doc comment) —
  // every other id in the list still shows as a raw id.
  it("shows the active Dataset's real name instead of its raw id, leaving every other id as-is", () => {
    invokeMock.mockResolvedValueOnce([]);
    const project = makeProject({ dataset_ids: ["d1", "d2"] });

    render(<ProjectNavigator activeProjectId={project.id} project={project} activeDatasetId="d1" activeDatasetName="Orders (deduped)" onSelectProject={() => {}} />);

    expect(screen.getByText("Orders (deduped)")).toBeInTheDocument();
    expect(screen.queryByText("d1")).not.toBeInTheDocument();
    expect(screen.getByText("d2")).toBeInTheDocument();
  });

  it("Stage 5b item 1: Recipe References and Supporting Objects are hidden rather than shown as dev-facing 'no command exists yet' text", () => {
    invokeMock.mockResolvedValueOnce([]);
    render(<ProjectNavigator activeProjectId={null} project={null} activeDatasetId={null} activeDatasetName={null} onSelectProject={() => {}} />);

    expect(screen.queryByRole("heading", { name: "Recipe References" })).not.toBeInTheDocument();
    expect(screen.queryByRole("heading", { name: "Supporting Objects" })).not.toBeInTheDocument();
    expect(screen.queryByText(/no command exists/i)).not.toBeInTheDocument();
  });
});
