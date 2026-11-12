import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { makeProject } from "../../test/fixtures";
import { ProjectProperties } from "./ProjectProperties";

describe("ProjectProperties", () => {
  it("renders the real Project's fields read-only, no edit affordance", () => {
    const project = makeProject({ name: "Orders Project" });
    render(<ProjectProperties project={project} />);

    expect(screen.getByText("Orders Project")).toBeInTheDocument();
    // IdChip shortens the visible text but always carries the real,
    // untruncated id in its `title`.
    expect(screen.getByTitle(project.id)).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).not.toBeInTheDocument();
    // The one real button here is IdChip's own Copy action — never an
    // edit/delete/save affordance on this working object's display.
    expect(screen.queryByRole("button", { name: /edit|delete|save/i })).not.toBeInTheDocument();
  });

  it("shows a clear empty state when no Project is open", () => {
    render(<ProjectProperties project={null} />);
    expect(screen.getByText("No project open.")).toBeInTheDocument();
  });
});
