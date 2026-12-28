import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { ForbiddenPage, NotFoundPage } from "./ErrorPages";

describe("routing error pages (FR-116)", () => {
  it("FR-116 shows safe forbidden and not-found actions", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/roles", "/audit"]}>
        <ForbiddenPage />
        <NotFoundPage />
      </MemoryRouter>,
    );
    expect(screen.getByText("403 · Access Denied")).toBeInTheDocument();
    expect(screen.getByText("404 · Page Not Found")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Go back/i })[0]!);
    expect(screen.getByText(/permission to view/i)).toBeInTheDocument();
  });
});
