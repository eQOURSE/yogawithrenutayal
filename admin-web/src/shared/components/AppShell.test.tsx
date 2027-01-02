import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShell } from "./AppShell";
import { MockClock } from "@/core/clock";
import type { SessionState } from "@/core/auth/sessionStore";

const baseSession: SessionState = {
  status: "signedIn",
  staff: {
    id: "staff-test",
    displayName: "Test Staff",
    isSuperAdmin: false,
    isOwner: false,
  },
  csrfToken: "csrf-test",
  permissions: ["roles.manage", "staff.manage", "audit.read", "content.manage"],
  session: {
    idleExpiresAt: "2026-12-16T18:00:00.000Z",
    absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
  },
};

describe("AppShell (FR-114)", () => {
  it("FR-114 renders grouped navigation, staff status and offline indicator", () => {
    render(
      <MemoryRouter initialEntries={["/roles"]}>
        <AppShell
          session={baseSession}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          isOnline={false}
          onSignOut={vi.fn()}
        >
          <div>Shell content</div>
        </AppShell>
      </MemoryRouter>,
    );
    expect(screen.getByText("Account Admin")).toBeInTheDocument();
    expect(screen.getByText("Offline")).toBeInTheDocument();
    expect(screen.getByText("Staff")).toBeInTheDocument();
    expect(screen.getByText("Shell content")).toBeInTheDocument();
  });

  it("FR-114 distinguishes owner and unassigned staff", () => {
    const owner = {
      ...baseSession,
      staff: { ...baseSession.staff, isOwner: true },
    };
    const unassigned = { ...baseSession, permissions: [] };
    const { rerender } = render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShell
          session={owner}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          onSignOut={vi.fn()}
        >
          <div>Owner content</div>
        </AppShell>
      </MemoryRouter>,
    );
    expect(screen.getByText("Owner")).toBeInTheDocument();
    rerender(
      <MemoryRouter initialEntries={["/unknown"]}>
        <AppShell
          session={unassigned}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          onSignOut={vi.fn()}
        >
          <div>Unassigned content</div>
        </AppShell>
      </MemoryRouter>,
    );
    expect(screen.getByText("No Roles Assigned")).toBeInTheDocument();
  });
});
