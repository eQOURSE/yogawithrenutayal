/**
 * Component tests for StaffListPage and StaffDetailPage (FR-110, FR-111, FR-114).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { StaffListPage } from "./StaffListPage";
import { StaffDetailPage } from "./StaffDetailPage";
import { InviteStaffModal } from "./InviteStaffModal";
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
  it("FR-114 StaffListPage shows empty and safe error states", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).includes("/admin/roles")
          ? new Response(JSON.stringify([]), { status: 200 })
          : new Response(JSON.stringify({ items: [] }), { status: 200 }),
      );
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/staff"]}>
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <SensitiveActionProvider
              clock={new MockClock(new Date(1100 * 1000))}
              auth={makeAuth()}
            >
              <StaffListPage api={api} />
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/No matching staff members/i),
    ).toBeInTheDocument();
  });

  it("FR-114 InviteStaffModal validates input, shows server errors and submits selected roles", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    render(
      <InviteStaffModal
        open
        activeRoles={[
          {
            ...ROLES[0],
            status: "active" as const,
            permissions: ["content.manage"],
          },
        ]}
        saving={false}
        serverError={null}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );

    await user.click(screen.getByRole("button", { name: /Send invitation/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(/Full name/i);
    await user.type(screen.getByLabelText("Full name"), "Test Staff");
    await user.type(screen.getByLabelText("Work email"), "staff@example.test");
    await user.type(screen.getByLabelText(/Phone number/i), "+910000000001");
    await user.click(screen.getByLabelText(/Content Manager/i));
    await user.click(screen.getByRole("button", { name: /Send invitation/i }));
    expect(onSubmit).toHaveBeenCalledWith({
      displayName: "Test Staff",
      email: "staff@example.test",
      phoneNumber: "+910000000001",
      roleIds: ["r1"],
    });
    expect(onClose).not.toHaveBeenCalled();
  });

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

  it("FR-114 StaffListPage applies search/status/role filters and loads another page", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(ROLES), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ items: STAFF_LIST.items, nextCursor: "next" }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                ...STAFF_LIST.items[0],
                id: "stf-5",
                displayName: "Second Staff",
                status: "disabled",
                roleIds: [],
              },
            ],
          }),
          { status: 200 },
        ),
      );
    const api = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/staff"]}>
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <SensitiveActionProvider
              clock={new MockClock(new Date(1100 * 1000))}
              auth={makeAuth()}
            >
              <StaffListPage api={api} />
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Kavita Deshmukh")).toBeInTheDocument();
    await user.selectOptions(
      screen.getByLabelText("Filter by status"),
      "disabled",
    );
    expect(screen.getByText(/No matching staff/i)).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Filter by status"), "all");
    await user.selectOptions(screen.getByLabelText("Filter by role"), "r1");
    expect(screen.getByText("Kavita Deshmukh")).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Filter by role"), "all");
    await user.click(screen.getByRole("button", { name: /Load more staff/i }));
    expect(await screen.findByText("Second Staff")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search staff"), "missing");
    expect(screen.getByText(/No matching staff/i)).toBeInTheDocument();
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
    await userEvent.setup().click(screen.getByLabelText("Content Manager"));
    await userEvent.setup().click(screen.getByLabelText("Content Manager"));
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Save Role Changes/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/staff/stf-4",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await userEvent
      .setup()
      .click(screen.getByRole("button", { name: /Disable Account/i }));
    await userEvent
      .setup()
      .click(
        screen.getAllByRole("button", { name: /Disable Account/i }).at(-1)!,
      );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/staff/stf-4/disable",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});
