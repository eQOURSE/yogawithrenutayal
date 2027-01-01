import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { ModuleRegistry } from "./ModuleRegistry";

describe("ModuleRegistry (FR-114)", () => {
  it("FR-114 renders the registry placeholder", () => {
    render(<ModuleRegistry />);
    expect(screen.getByText("Module Registry")).toBeInTheDocument();
  });
});
