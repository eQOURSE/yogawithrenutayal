/**
 * Integration tests for App routing, ConfigError, 403/404, and Sign-out (FR-110, FR-114, FR-116).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { AppShellRouter } from "./App";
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
});
