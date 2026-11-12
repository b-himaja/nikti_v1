import { describe, expect, it } from "vitest";

import { formatTimestamp } from "./format";

describe("formatTimestamp", () => {
  it("renders a real epoch-millis value as a human-readable date, never the raw number", () => {
    const result = formatTimestamp(1_700_000_000_000);
    expect(result).not.toBe("1700000000000");
    expect(result).toMatch(/2023/);
  });
});
