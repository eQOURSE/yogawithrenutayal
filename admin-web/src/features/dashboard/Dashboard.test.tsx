/**
 * Component tests for Admin Home Dashboard (FR-109, FR-114).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { Dashboard } from "./Dashboard";
import type { SessionState } from "@/core/auth/sessionStore";

describe("Dashboard (FR-109, FR-114)", () => {
  it("FR-114 shows visible module links for authorized staff", () => {
    const session: SessionState = {
      status: "signedIn",
      staff: {
        id: "stf-1",
        displayName: "Ananya Sharma",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf",
      permissions: ["roles.manage", "content.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    };

    render(
      <MemoryRouter>
        <Dashboard session={session} onSignOut={vi.fn()} />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/Welcome back, Ananya Sharma/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Roles & Permissions/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /FAQs/i })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /Students/i })).toBeNull();
  });

  it("FR-109 shows No access empty state when staff has zero permissions", () => {
    const session: SessionState = {
      status: "signedIn",
      staff: {
        id: "stf-2",
        displayName: "Rohan Verma",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf",
      permissions: [],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    };

    render(
      <MemoryRouter>
        <Dashboard session={session} onSignOut={vi.fn()} />
      </MemoryRouter>,
    );

    expect(screen.getByText(/No modules assigned yet/i)).toBeInTheDocument();
  });
});
