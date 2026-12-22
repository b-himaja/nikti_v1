import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { Tabs } from "./Tabs";

const TABS = [
  { id: "a" as const, label: "Alpha" },
  { id: "b" as const, label: "Beta" },
  { id: "c" as const, label: "Gamma" },
];

// QA Round 1, F2: affordance (a real active state, roving tabindex so
// only the active tab is in the normal Tab order) and arrow-key
// navigation between tabs, wrapping at either end.
describe("Tabs", () => {
  it("only the active tab is aria-selected and in the normal Tab order (tabIndex 0), every other tab is tabIndex -1", () => {
    render(<Tabs ariaLabel="Test tabs" tabs={TABS} active="b" onChange={() => {}} />);

    expect(screen.getByRole("tab", { name: "Alpha" })).toHaveAttribute("tabIndex", "-1");
    expect(screen.getByRole("tab", { name: "Beta" })).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tab", { name: "Beta" })).toHaveAttribute("tabIndex", "0");
    expect(screen.getByRole("tab", { name: "Gamma" })).toHaveAttribute("tabIndex", "-1");
  });

  it("ArrowRight moves to and activates the next tab, wrapping from the last back to the first", () => {
    const onChange = vi.fn();
    render(<Tabs ariaLabel="Test tabs" tabs={TABS} active="c" onChange={onChange} />);

    fireEvent.keyDown(screen.getByRole("tab", { name: "Gamma" }), { key: "ArrowRight" });

    expect(onChange).toHaveBeenCalledWith("a");
  });

  it("ArrowLeft moves to and activates the previous tab, wrapping from the first back to the last", () => {
    const onChange = vi.fn();
    render(<Tabs ariaLabel="Test tabs" tabs={TABS} active="a" onChange={onChange} />);

    fireEvent.keyDown(screen.getByRole("tab", { name: "Alpha" }), { key: "ArrowLeft" });

    expect(onChange).toHaveBeenCalledWith("c");
  });

  it("ArrowRight from the middle tab moves to the next one, not wrapping", () => {
    const onChange = vi.fn();
    render(<Tabs ariaLabel="Test tabs" tabs={TABS} active="a" onChange={onChange} />);

    fireEvent.keyDown(screen.getByRole("tab", { name: "Alpha" }), { key: "ArrowRight" });

    expect(onChange).toHaveBeenCalledWith("b");
  });

  it("a key other than the arrow keys does nothing", () => {
    const onChange = vi.fn();
    render(<Tabs ariaLabel="Test tabs" tabs={TABS} active="a" onChange={onChange} />);

    fireEvent.keyDown(screen.getByRole("tab", { name: "Alpha" }), { key: "Enter" });

    expect(onChange).not.toHaveBeenCalled();
  });
});
