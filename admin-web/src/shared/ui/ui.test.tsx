/**
 * Component tests for MarkdownPreview, UI kit, and AppShell (FR-114, FR-129).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { MarkdownPreview } from "./MarkdownPreview";
import { AppShell } from "@/shared/components/AppShell";
import { MockClock } from "@/core/clock";
import type { SessionState } from "@/core/auth/sessionStore";

describe("MarkdownPreview (FR-129)", () => {
  it("FR-129 renders safe Markdown and blocks javascript: links and raw HTML", () => {
    const md = [
      "# Policy Heading",
      "",
      "Visit [Yoga Site](https://yogawithrenutayal.com) or [Bad](javascript:alert(1)).",
      "",
      "<script>alert('xss')</script>",
    ].join("\n");

    const { container } = render(<MarkdownPreview markdown={md} />);
    expect(
      screen.getByRole("heading", { name: "Policy Heading" }),
    ).toBeInTheDocument();

    const safeLink = screen.getByRole("link", { name: "Yoga Site" });
    expect(safeLink).toHaveAttribute("href", "https://yogawithrenutayal.com");
    expect(safeLink).toHaveAttribute("rel", "noopener noreferrer");

    expect(screen.queryByRole("link", { name: "Bad" })).toBeNull();
    expect(screen.getByText(/Bad/)).toBeInTheDocument();
    expect(container.querySelector("script")).toBeNull();
  });
});

describe("AppShell (FR-114)", () => {
  it("FR-114 shows only permitted navigation modules, staff name, IST time, and sign-out", async () => {
    const user = userEvent.setup();
    const onSignOut = vi.fn();
    const clock = new MockClock(new Date("2026-12-16T10:30:00.000Z")); // 16:00 IST

    const session: SessionState = {
      status: "signedIn",
      staff: {
        id: "stf-1",
        displayName: "Ananya Sharma",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-1",
      permissions: ["roles.manage", "content.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    };

    render(
      <MemoryRouter initialEntries={["/roles"]}>
        <AppShell
          session={session}
          clock={clock}
          isOnline={true}
          onSignOut={onSignOut}
        >
          <div>Page Content</div>
        </AppShell>
      </MemoryRouter>,
    );

    expect(screen.getByText("Yoga With Renu Tayal")).toBeInTheDocument();
    expect(screen.getByText("Ananya Sharma")).toBeInTheDocument();
    expect(screen.getByText("Owner")).toBeInTheDocument();
    expect(screen.getByText(/16:00 IST/)).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Roles & Permissions/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Staff Directory/ })).toBeNull();

    await user.click(screen.getByRole("button", { name: /Sign out/i }));
    expect(onSignOut).toHaveBeenCalledTimes(1);
  });
});
