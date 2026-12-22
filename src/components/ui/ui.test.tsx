import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Badge, Button, DataTable, EmptyState, Notice, StatusPill, Tabs, ToastProvider, TrustLabelPill, useToast } from "./index";

describe("Button", () => {
  it("renders its variant class and shows a disabled-reason tooltip only while disabled", () => {
    const { rerender } = render(
      <Button variant="primary" disabled disabledReason="needs an active version">
        recipe.apply
      </Button>,
    );
    const btn = screen.getByRole("button", { name: "recipe.apply" });
    expect(btn.className).toContain("ui-button--primary");
    expect(btn).toHaveProperty("disabled", true);
    expect(btn.getAttribute("title")).toBe("needs an active version");

    rerender(
      <Button variant="primary" disabledReason="needs an active version">
        recipe.apply
      </Button>,
    );
    expect(screen.getByRole("button", { name: "recipe.apply" }).getAttribute("title")).toBeNull();
  });
});

describe("Badge / StatusPill", () => {
  it("maps Active to the active variant and an unrecognized state to neutral, never guessing a color", () => {
    render(
      <>
        <StatusPill state="Active" />
        <StatusPill state="SomeFutureState" />
      </>,
    );
    expect(screen.getByText("Active").className).toContain("ui-badge--active");
    expect(screen.getByText("SomeFutureState").className).toContain("ui-badge--neutral");
  });

  it("TrustLabelPill renders the closed vocabulary's written form for FullData", () => {
    render(<TrustLabelPill label="FullData" />);
    expect(screen.getByText("Full Data")).toBeInTheDocument();
  });

  // QA Round 1, F7: every label in the closed set (INSPECTION_REPORT_
  // DESIGN_SPEC.md §6.13) gets a real, accessible description — shown
  // on hover AND keyboard focus (never just a native `title`, which a
  // screen reader and a keyboard-only user both miss), from one shared
  // definition source.
  describe("TrustLabelPill: every closed-vocabulary label has an accessible description", () => {
    const labels = ["Measured", "Derived", "Detected", "Metadata", "FullData", "Sampled", "Pattern"];
    for (const label of labels) {
      it(label, () => {
        render(<TrustLabelPill label={label} />);
        const pill = screen.getByText(label === "FullData" ? "Full Data" : label).closest(".ui-badge-with-tooltip");
        expect(pill).not.toBeNull();
        const describedBy = pill!.getAttribute("aria-describedby");
        expect(describedBy).toBeTruthy();
        const description = document.getElementById(describedBy!);
        expect(description).toHaveAttribute("role", "tooltip");
        expect(description!.textContent).not.toBe("");
      });
    }
  });

  it("Badge never applies a bare variant class without the base ui-badge class", () => {
    render(<Badge variant="warning">definition invalid</Badge>);
    const el = screen.getByText("definition invalid");
    expect(el.className).toContain("ui-badge");
    expect(el.className).toContain("ui-badge--warning");
  });
});

describe("DataTable", () => {
  it("renders real rows via the column render functions, and an empty message when there are none", () => {
    const columns = [
      { key: "name", header: "Name", render: (r: { name: string }) => r.name },
      { key: "count", header: "Count", numeric: true, render: (r: { count: number }) => r.count },
    ];
    const { rerender } = render(<DataTable ariaLabel="Things" columns={columns} rows={[{ name: "orders", count: 3 }]} rowKey={(r) => r.name} />);
    expect(screen.getByRole("columnheader", { name: "Count" })).toBeInTheDocument();
    expect(screen.getByText("orders")).toBeInTheDocument();
    expect(screen.getByText("3")).toBeInTheDocument();

    rerender(<DataTable ariaLabel="Things" columns={columns} rows={[]} rowKey={(r) => r.name} emptyMessage="No tables imported yet." />);
    expect(screen.getByText("No tables imported yet.")).toBeInTheDocument();
  });
});

describe("Notice", () => {
  it("uses role=alert for error notices and role=status for info/warning", () => {
    const { rerender } = render(<Notice kind="error">Rejected: definition has blocking errors</Notice>);
    expect(screen.getByRole("alert")).toHaveTextContent("Rejected: definition has blocking errors");
    rerender(<Notice kind="info">1 row(s) were excluded as malformed.</Notice>);
    expect(screen.getByRole("status")).toHaveTextContent("1 row(s) were excluded as malformed.");
  });
});

describe("EmptyState", () => {
  it("renders the plain-language next-action description", () => {
    render(<EmptyState title="No Tables yet" description="Import a CSV to get started." />);
    expect(screen.getByText("Import a CSV to get started.")).toBeInTheDocument();
  });
});

describe("Tabs", () => {
  it("marks the active tab aria-selected and dispatches onChange with the real tab id on click", () => {
    const onChange = vi.fn();
    render(
      <Tabs
        ariaLabel="Project Bottom Panel tabs"
        tabs={[
          { id: "log", label: "Operation Log" },
          { id: "recipes", label: "Recipes" },
        ]}
        active="log"
        onChange={onChange}
      />,
    );
    expect(screen.getByRole("tab", { name: "Operation Log" })).toHaveAttribute("aria-selected", "true");
    fireEvent.click(screen.getByRole("tab", { name: "Recipes" }));
    expect(onChange).toHaveBeenCalledWith("recipes");
  });
});

function ToastDemo() {
  const { show } = useToast();
  return (
    <button type="button" onClick={() => show("ruleset.release: released", "info")}>
      fire
    </button>
  );
}

describe("ToastProvider / useToast", () => {
  it("shows a real toast on demand and useToast throws outside a provider", () => {
    render(
      <ToastProvider>
        <ToastDemo />
      </ToastProvider>,
    );
    fireEvent.click(screen.getByRole("button", { name: "fire" }));
    expect(screen.getByRole("status")).toHaveTextContent("ruleset.release: released");

    expect(() => render(<ToastDemo />)).toThrow(/useToast/);
  });
});
