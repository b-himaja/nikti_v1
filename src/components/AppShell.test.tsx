import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useUiStore } from "../store/uiStore";
import { AppShell } from "./AppShell";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
  useUiStore.setState({ activeWorkspace: "table-repository", activeProjectId: null, activeProjectName: null, activeDataset: null });
});

describe("AppShell", () => {
  it("marks the real current nav area aria-current, and clicking another area navigates for real", () => {
    useUiStore.setState({ activeWorkspace: "table-repository" });
    render(
      <AppShell>
        <p>content</p>
      </AppShell>,
    );

    expect(screen.getByTestId("nav-tables")).toHaveAttribute("aria-current", "true");
    expect(screen.getByTestId("nav-knowledge")).toHaveAttribute("aria-current", "false");

    fireEvent.click(screen.getByTestId("nav-knowledge"));
    expect(useUiStore.getState().activeWorkspace).toBe("knowledge-repository-browser");
  });

  it("keeps the prototype banner's real wording, now as a slim status line", () => {
    render(
      <AppShell>
        <p>content</p>
      </AppShell>,
    );
    expect(screen.getByRole("status", { name: "Prototype data notice" })).toHaveTextContent(/resets when the app restarts/);
  });

  it("breadcrumbs reflect the real active Project/Dataset context, not a fixed label", () => {
    useUiStore.setState({
      activeWorkspace: "project",
      activeProjectName: "Orders Project",
      activeDataset: { id: "d1", name: "orders", project_id: "p1" } as never,
    });
    render(
      <AppShell>
        <p>content</p>
      </AppShell>,
    );
    const crumbs = screen.getByLabelText("Breadcrumb");
    expect(crumbs).toHaveTextContent("Projects");
    expect(crumbs).toHaveTextContent("Orders Project");
    expect(crumbs).toHaveTextContent("orders");
  });

  // Stage 6 item 6: the current page reads distinctly from its
  // ancestors — only the trailing crumb, never an earlier one.
  it("marks only the last breadcrumb as the current one", () => {
    useUiStore.setState({
      activeWorkspace: "project",
      activeProjectName: "Orders Project",
      activeDataset: { id: "d1", name: "orders", project_id: "p1" } as never,
    });
    render(
      <AppShell>
        <p>content</p>
      </AppShell>,
    );
    const crumbs = screen.getByLabelText("Breadcrumb");
    const current = crumbs.querySelector(".app-breadcrumbs__current");
    expect(current).toHaveTextContent("orders");
    expect(crumbs.querySelectorAll(".app-breadcrumbs__current")).toHaveLength(1);
  });
});
