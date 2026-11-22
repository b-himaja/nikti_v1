import { describe, expect, it } from "vitest";

import { formatTimestamp, humanizeSnakeCase } from "./format";

describe("formatTimestamp", () => {
  it("renders a real epoch-millis value as a human-readable date, never the raw number", () => {
    const result = formatTimestamp(1_700_000_000_000);
    expect(result).not.toBe("1700000000000");
    expect(result).toMatch(/2023/);
  });
});

describe("humanizeSnakeCase", () => {
  it("title-cases every underscore-separated word", () => {
    expect(humanizeSnakeCase("report_engine")).toBe("Report Engine");
    expect(humanizeSnakeCase("inspection_engine")).toBe("Inspection Engine");
  });

  it("leaves a single word capitalized, never lowercase", () => {
    expect(humanizeSnakeCase("engine")).toBe("Engine");
  });

  it("never crashes on a missing/empty value — a minimal or malformed report must not take the host app down", () => {
    expect(humanizeSnakeCase(undefined)).toBe("");
    expect(humanizeSnakeCase(null)).toBe("");
    expect(humanizeSnakeCase("")).toBe("");
  });
});
