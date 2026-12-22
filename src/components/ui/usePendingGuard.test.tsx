import { act, renderHook, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { usePendingGuard } from "./usePendingGuard";

// QA Round 2, R1: the one hook every mutating action in the app now
// funnels through to close the rapid-double-click race (see
// Toolbar.test.tsx's "rapid double-click" test for the real-world
// repro this was built to fix). Tested in isolation here, independent
// of any one component's own wiring.
describe("usePendingGuard", () => {
  it("busy is false before and after a call, and the call's own result is returned", async () => {
    const { result } = renderHook(() => usePendingGuard());
    expect(result.current.busy).toBe(false);

    let returned: unknown;
    await act(async () => {
      returned = await result.current.guard(async () => "done");
    });

    expect(returned).toBe("done");
    expect(result.current.busy).toBe(false);
  });

  it("a second call while the first is still in flight is a no-op, not queued — exactly one call to fn runs", async () => {
    const { result } = renderHook(() => usePendingGuard());
    const fn = vi.fn();
    let resolveFirst!: () => void;
    fn.mockImplementationOnce(
      () =>
        new Promise<string>((resolve) => {
          resolveFirst = () => resolve("first");
        }),
    );

    let firstResult: Promise<string | null>;
    let secondResult: Promise<string | null>;
    act(() => {
      firstResult = result.current.guard(fn);
    });
    await waitFor(() => expect(result.current.busy).toBe(true));
    act(() => {
      secondResult = result.current.guard(fn);
    });

    expect(fn).toHaveBeenCalledTimes(1);
    await expect(secondResult!).resolves.toBeNull();

    await act(async () => {
      resolveFirst();
      await firstResult;
    });
    expect(await firstResult!).toBe("first");
    expect(result.current.busy).toBe(false);
  });
});
