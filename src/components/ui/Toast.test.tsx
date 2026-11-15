import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ToastProvider, useToast } from "./Toast";

function Trigger() {
  const { show } = useToast();
  return (
    <div>
      <button onClick={() => show("info one")}>show info one</button>
      <button onClick={() => show("info two")}>show info two</button>
      <button onClick={() => show("info three")}>show info three</button>
      <button onClick={() => show("an error", "error")}>show error</button>
    </div>
  );
}

function renderWithProvider() {
  render(
    <ToastProvider>
      <Trigger />
    </ToastProvider>,
  );
}

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("ToastProvider", () => {
  it("shows at most 2 toasts at once, newest on top", () => {
    renderWithProvider();

    act(() => screen.getByText("show info one").click());
    act(() => screen.getByText("show info two").click());
    act(() => screen.getByText("show info three").click());

    const shown = screen.getAllByRole("status").map((el) => el.textContent);
    expect(shown).toHaveLength(2);
    expect(shown[0]).toContain("info three");
    expect(shown[1]).toContain("info two");
    expect(screen.queryByText("info one")).not.toBeInTheDocument();
  });

  it("auto-dismisses an info toast after 3 seconds", () => {
    renderWithProvider();
    act(() => screen.getByText("show info one").click());
    expect(screen.getByText("info one")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(2999));
    expect(screen.getByText("info one")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByText("info one")).not.toBeInTheDocument();
  });

  it("gives an error toast 6 seconds, not the shorter info lifetime", () => {
    renderWithProvider();
    act(() => screen.getByText("show error").click());

    act(() => vi.advanceTimersByTime(3000));
    expect(screen.getByText("an error")).toBeInTheDocument();

    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByText("an error")).not.toBeInTheDocument();
  });

  it("can be dismissed manually before its auto-dismiss timer fires", () => {
    renderWithProvider();
    act(() => screen.getByText("show info one").click());
    expect(screen.getByText("info one")).toBeInTheDocument();

    act(() => screen.getByRole("button", { name: "Dismiss notification" }).click());
    expect(screen.queryByText("info one")).not.toBeInTheDocument();
  });

  it("uses role=alert for an error toast and role=status for an info toast", () => {
    renderWithProvider();
    act(() => screen.getByText("show error").click());

    expect(screen.getByRole("alert")).toHaveTextContent("an error");
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });
});
