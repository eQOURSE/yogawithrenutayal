/**
 * Component tests for StaffListPage and StaffDetailPage (FR-110, FR-111, FR-114).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StaffListPage } from "./StaffListPage";
import { StaffDetailPage } from "./StaffDetailPage";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { ToastProvider } from "@/shared/ui/Primitives";
import { MockClock } from "@/core/clock";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";

const STAFF_LIST = {
  items: [
    {
      id: "stf-4",
      displayName: "Kavita Deshmukh",
      status: "active",
      isSuperAdmin: false,
      isOwner: false,
      roleIds: ["r1"],
      lastSignInAt: "2026-12-16T09:00:00.000Z",
    },
  ],
};

const STAFF_DETAIL = {
  ...STAFF_LIST.items[0],
  phoneNumber: "+919820451209",
  email: "kavita.d@yogawithrenutayal.com",
};

const ROLES = [
  {
    id: "r1",
    name: "Content Manager",
    description: "Content",
    permissions: ["content.manage"],
    status: "active",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
];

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
    signOut: vi.fn(),
  };
}

describe("Staff pages (FR-110, FR-111, FR-114)", () => {
  it("FR-114 StaffListPage omits phone and email columns", async () => {
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/roles")) {
        return new Response(JSON.stringify(ROLES), { status: 200 });
      }
      return new Response(JSON.stringify(STAFF_LIST), { status: 200 });
    });

    const store = createSessionStore(async () => ({
      staff: {
        id: "s1",
        displayName: "Ananya",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-1",
      permissions: ["staff.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    await store.refresh();
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/staff"]}>
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <SensitiveActionProvider clock={clock} auth={makeAuth()}>
              <StaffListPage api={api} />
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText("Kavita Deshmukh")).toBeInTheDocument(),
    );
    expect(screen.queryByText(/Email/i)).toBeNull();
    expect(screen.queryByText(/Phone/i)).toBeNull();
  });

  it("FR-114 StaffDetailPage displays detail-only phone and email", async () => {
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/roles")) {
        return new Response(JSON.stringify(ROLES), { status: 200 });
      }
      return new Response(JSON.stringify(STAFF_DETAIL), { status: 200 });
    });

    const store = createSessionStore(async () => ({
      staff: {
        id: "s1",
        displayName: "Ananya",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-1",
      permissions: ["staff.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    await store.refresh();
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/staff/stf-4"]}>
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <SensitiveActionProvider clock={clock} auth={makeAuth()}>
              <Routes>
                <Route
                  path="/staff/:id"
                  element={<StaffDetailPage api={api} currentStaffId="s1" />}
                />
              </Routes>
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText("+919820451209")).toBeInTheDocument(),
    );
    expect(
      screen.getByText("kavita.d@yogawithrenutayal.com"),
    ).toBeInTheDocument();
  });
});
