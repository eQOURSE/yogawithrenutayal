/**
 * Integration tests for App routing, ConfigError, 403/404, and Sign-out (FR-110, FR-114, FR-116).
 */

import { afterEach, describe, it, expect, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import App, { AppShellRouter } from "./App";
import { MockClock } from "@/core/clock";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";
import type { ConfigResult } from "@/core/config";

function makeAuth(): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn(),
    startPhoneSignIn: vi.fn(),
    confirmCode: vi.fn(),
    sendPasswordReset: vi.fn(),
    getFreshIdToken: vi.fn().mockResolvedValue("fresh"),
    getAuthTime: vi.fn().mockResolvedValue(1000),
    currentUid: vi.fn().mockReturnValue("uid-1"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi.fn(),
    signOut: vi.fn().mockResolvedValue(undefined),
  };
}

const VALID_CONFIG: ConfigResult = {
  ok: true,
  config: {
    apiBaseUrl: "http://localhost:3000",
    firebase: {
      apiKey: "key",
      authDomain: "test.firebaseapp.com",
      projectId: "test",
      appId: "1:1:web:1",
    },
    mode: "test",
  },
};

describe("AppShellRouter (FR-110, FR-114, FR-116)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("FR-110 renders the browser bootstrap configuration failure safely", () => {
    for (const variable of [
      "VITE_API_BASE_URL",
      "VITE_FIREBASE_API_KEY",
      "VITE_FIREBASE_AUTH_DOMAIN",
      "VITE_FIREBASE_PROJECT_ID",
      "VITE_FIREBASE_APP_ID",
      "VITE_FIREBASE_AUTH_EMULATOR_URL",
    ]) {
      vi.stubEnv(variable, "");
    }

    render(<App />);
    expect(
      screen.getByRole("heading", { name: /Unable to start Admin Panel/i }),
    ).toBeInTheDocument();
    for (const variable of [
      "VITE_API_BASE_URL",
      "VITE_FIREBASE_API_KEY",
      "VITE_FIREBASE_AUTH_DOMAIN",
      "VITE_FIREBASE_PROJECT_ID",
      "VITE_FIREBASE_APP_ID",
    ]) {
      expect(screen.getByText(variable)).toBeInTheDocument();
    }
    expect(screen.queryByText("http://localhost:3000")).not.toBeInTheDocument();
  });

  it("FR-110 renders ConfigErrorPage when config is invalid", () => {
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, vi.fn());

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShellRouter
          configResult={{
            ok: false,
            invalidVariableNames: ["VITE_FIREBASE_API_KEY"],
          }}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          session={store}
          api={api}
          auth={makeAuth()}
          onRetryConfig={vi.fn()}
        />
      </MemoryRouter>,
    );

    expect(
      screen.getByText(/Unable to start Admin Panel/i),
    ).toBeInTheDocument();
    expect(screen.getByText("VITE_FIREBASE_API_KEY")).toBeInTheDocument();
  });

  it("FR-116 renders 403 for forbidden module and 404 for unknown/gated route", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          staff: {
            id: "s1",
            displayName: "Meera Nair",
            isSuperAdmin: false,
            isOwner: false,
          },
          csrfToken: "csrf",
          permissions: ["audit.read"],
          session: {
            idleExpiresAt: "2026-12-16T18:00:00.000Z",
            absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
          },
        }),
        { status: 200 },
      ),
    );
    const store = createSessionStore(async () => ({
      staff: {
        id: "s1",
        displayName: "Meera Nair",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf",
      permissions: ["audit.read"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    const api = new ApiClient(store, fetchSpy);

    const { unmount } = render(
      <MemoryRouter initialEntries={["/roles"]}>
        <AppShellRouter
          configResult={VALID_CONFIG}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          session={store}
          api={api}
          auth={makeAuth()}
          onRetryConfig={vi.fn()}
        />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText(/403 · Access Denied/i)).toBeInTheDocument(),
    );
    unmount();

    render(
      <MemoryRouter initialEntries={["/students"]}>
        <AppShellRouter
          configResult={VALID_CONFIG}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          session={store}
          api={api}
          auth={makeAuth()}
          onRetryConfig={vi.fn()}
        />
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText(/404 · Page Not Found/i)).toBeInTheDocument(),
    );
  });

  it("FR-110 clears the session and Firebase identity even when sign-out network deletion fails", async () => {
    const user = userEvent.setup();
    const store = createSessionStore(async () => ({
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
    }));
    await store.refresh();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("offline"));
    const auth = makeAuth();
    const api = new ApiClient(store, fetchSpy);

    render(
      <MemoryRouter initialEntries={["/"]}>
        <AppShellRouter
          configResult={VALID_CONFIG}
          clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
          session={store}
          api={api}
          auth={auth}
          onRetryConfig={vi.fn()}
        />
      </MemoryRouter>,
    );

    await user.click(screen.getAllByRole("button", { name: /Sign out/i })[0]!);
    await waitFor(() =>
      expect(store.getSnapshot()).toEqual({ status: "signedOut" }),
    );
    expect(auth.signOut).toHaveBeenCalledOnce();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/v1/admin/auth/sessions/current",
      expect.objectContaining({ method: "DELETE" }),
    );
  });

  it("FR-114 renders each configured route behind its protected shell", async () => {
    const staff = {
      id: "staff-2",
      displayName: "Test Staff",
      status: "active",
      isSuperAdmin: false,
      isOwner: true,
      roleIds: [],
      lastSignInAt: "2026-12-16T09:00:00.000Z",
    };
    const store = createSessionStore(async () => ({
      staff: {
        id: "staff-1",
        displayName: "Test Owner",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-test",
      permissions: [
        "roles.manage",
        "staff.manage",
        "audit.read",
        "content.manage",
      ],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    await store.refresh();
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/staff/") && !url.endsWith("/admin/staff")) {
        return new Response(
          JSON.stringify({
            ...staff,
            phoneNumber: "+910000000001",
            email: "staff@example.test",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/admin/staff"))
        return new Response(JSON.stringify({ items: [staff] }), {
          status: 200,
        });
      if (url.includes("/admin/roles"))
        return new Response(JSON.stringify([]), { status: 200 });
      if (url.includes("/admin/permissions"))
        return new Response(JSON.stringify([]), { status: 200 });
      if (url.includes("/admin/audit-events"))
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      if (url.includes("/admin/faq-categories"))
        return new Response(JSON.stringify([]), { status: 200 });
      if (url.includes("/admin/faqs"))
        return new Response(JSON.stringify([]), { status: 200 });
      if (url.includes("/health/live"))
        return new Response(
          JSON.stringify({
            status: "ok",
            serverTime: "2026-12-16T10:00:00.000Z",
          }),
          { status: 200 },
        );
      if (url.includes("/health/ready"))
        return new Response(JSON.stringify({ status: "ok", checks: [] }), {
          status: 200,
        });
      return new Response(JSON.stringify([]), { status: 200 });
    });
    const api = new ApiClient(store, fetchSpy);
    const auth = makeAuth();
    const routes = [
      ["/", "Welcome back"],
      ["/roles", "Roles & Permissions"],
      ["/staff", "Staff Directory"],
      ["/staff/staff-2", "Test Staff"],
      ["/audit", "Audit Log"],
      ["/content/faq-categories", "FAQ Categories"],
      ["/content/faqs", "Frequently Asked Questions"],
      ["/content/policies", "Legal & Platform Policies"],
      ["/status", "System Status"],
    ] as const;
    for (const [path, heading] of routes) {
      render(
        <MemoryRouter initialEntries={[path]}>
          <AppShellRouter
            configResult={VALID_CONFIG}
            clock={new MockClock(new Date("2026-12-16T10:00:00.000Z"))}
            session={store}
            api={api}
            auth={auth}
            onRetryConfig={vi.fn()}
          />
        </MemoryRouter>,
      );
      expect(
        (await screen.findAllByText(new RegExp(heading, "i"))).length,
      ).toBeGreaterThan(0);
      cleanup();
    }
  });
});
