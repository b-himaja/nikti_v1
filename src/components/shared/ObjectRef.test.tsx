import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { makeTable } from "../../test/fixtures";
import { ObjectRef } from "./ObjectRef";

const invokeMock = vi.fn();
vi.mock("@tauri-apps/api/core", () => ({
  invoke: (...args: unknown[]) => invokeMock(...args),
}));

afterEach(() => {
  invokeMock.mockReset();
});

describe("ObjectRef", () => {
  it("resolves an ImportedTable's real name via open_table_information", async () => {
    invokeMock.mockResolvedValueOnce(makeTable({ id: "11111111-1111-4111-8111-111111111111", descriptive_metadata: { table_name: "orders_messy", data_dictionary_id: null } }));

    render(<ObjectRef type="ImportedTable" id="11111111-1111-4111-8111-111111111111" />);

    expect(invokeMock).toHaveBeenCalledWith("open_table_information", { tableId: "11111111-1111-4111-8111-111111111111" });
    expect(await screen.findByText("Imported Table — orders_messy")).toBeInTheDocument();
    expect(screen.getByTitle("11111111-1111-4111-8111-111111111111")).toBeInTheDocument();
  });

  it("resolves a Report's real kind via open_report, never a raw id-only label", async () => {
    invokeMock.mockResolvedValueOnce({ report: { Validation: { report_title: "x" } }, content: {} });

    render(<ObjectRef type="Report" id="22222222-2222-4222-8222-222222222222" />);

    expect(invokeMock).toHaveBeenCalledWith("open_report", { reportId: "22222222-2222-4222-8222-222222222222" });
    expect(await screen.findByText("Validation Report")).toBeInTheDocument();
  });

  it("uses the caller-supplied datasetName when one is known, never a fabricated name", () => {
    render(<ObjectRef type="Dataset" id="33333333-3333-4333-8333-333333333333" datasetName="Orders (deduped)" />);

    expect(screen.getByText("Dataset — Orders (deduped)")).toBeInTheDocument();
    expect(invokeMock).not.toHaveBeenCalled();
  });

  it("falls back to a short descriptive label for a Dataset with no known name, never an invented one", () => {
    render(<ObjectRef type="Dataset" id="44444444-4444-4444-8444-444444444444" />);

    expect(screen.getByText("Dataset")).toBeInTheDocument();
    expect(screen.queryByText(/Dataset —/)).not.toBeInTheDocument();
  });

  it("falls back to a neutral type label while a Table's name is still resolving, never raw JSON", () => {
    invokeMock.mockReturnValueOnce(new Promise(() => {}));

    render(<ObjectRef type="ImportedTable" id="55555555-5555-4555-8555-555555555555" />);

    expect(screen.getByText("Imported Table")).toBeInTheDocument();
    expect(screen.queryByText(/[{}]/)).not.toBeInTheDocument();
  });
});
