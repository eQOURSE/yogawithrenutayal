import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { ProtectedRoute } from "./ProtectedRoute";
import { MODULES } from "@/features/registry/modules";
import type { SessionState, SessionStore } from "@/core/auth/sessionStore";

function staticStore(state: SessionState): SessionStore {
  return {
    getSnapshot: () => state,
    subscribe: () => () => undefined,
    refresh: vi.fn().mockResolvedValue(undefined),
    acceptSessionExchange: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
  };
}

const signedIn: SessionState = {
  status: "signedIn",
  staff: {
    id: "staff-1",
    displayName: "Test Staff",
    isSuperAdmin: false,
    isOwner: true,
  },
  csrfToken: "csrf-test",
  permissions: ["roles.manage"],
  session: {
    idleExpiresAt: "2026-12-16T18:00:00.000Z",
    absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
  },
};

describe("ProtectedRoute (FR-116)", () => {
  it("FR-116 renders loading, authorized and home states", () => {
    render(
      <MemoryRouter>
        <ProtectedRoute
          session={staticStore({ status: "unknown" })}
          moduleEntry={null}
        >
          <div>Loading child</div>
        </ProtectedRoute>
      </MemoryRouter>,
    );
    expect(
      document.querySelector('[class*="skeletonLine"]'),
    ).toBeInTheDocument();

    render(
      <MemoryRouter>
        <ProtectedRoute
          session={staticStore(signedIn)}
          moduleEntry={MODULES.find((entry) => entry.key === "roles") ?? null}
        >
          <div>Authorized child</div>
        </ProtectedRoute>
      </MemoryRouter>,
    );
    expect(screen.getByText("Authorized child")).toBeInTheDocument();
  });

  it("FR-116 redirects signed-out and expired home sessions safely", () => {
    render(
      <MemoryRouter initialEntries={["/"]}>
        <Routes>
          <Route
            path="*"
            element={
              <ProtectedRoute
                session={staticStore({ status: "expired", returnTo: "/roles" })}
                moduleEntry={null}
                requireHome
              >
                <div>Home</div>
              </ProtectedRoute>
            }
          />
          <Route path="/sign-in" element={<div>Sign in</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Sign in")).toBeInTheDocument();

    render(
      <MemoryRouter initialEntries={["/roles"]}>
        <Routes>
          <Route
            path="*"
            element={
              <ProtectedRoute
                session={staticStore({ status: "signedOut" })}
                moduleEntry={
                  MODULES.find((entry) => entry.key === "roles") ?? null
                }
              >
                <div>Protected</div>
              </ProtectedRoute>
            }
          />
          <Route path="/sign-in" element={<div>Signed out sign in</div>} />
        </Routes>
      </MemoryRouter>,
    );
    expect(screen.getByText("Signed out sign in")).toBeInTheDocument();
  });

  it("FR-116 renders forbidden and not-found decisions and supports going back", async () => {
    const user = userEvent.setup();
    render(
      <MemoryRouter initialEntries={["/roles"]}>
        <ProtectedRoute
          session={staticStore({ ...signedIn, permissions: [] })}
          moduleEntry={MODULES.find((entry) => entry.key === "roles") ?? null}
        >
          <div>Forbidden child</div>
        </ProtectedRoute>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Access Denied/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Go back" })[1]!);

    render(
      <MemoryRouter initialEntries={["/missing"]}>
        <ProtectedRoute session={staticStore(signedIn)} moduleEntry={null}>
          <div>Not found child</div>
        </ProtectedRoute>
      </MemoryRouter>,
    );
    expect(screen.getByText(/Page Not Found/i)).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Go back" })[1]!);
  });
});
