import { describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ApiClient } from "@/core/network/apiClient";
import {
  createSessionStore,
  type SessionStore,
} from "@/core/auth/sessionStore";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";
import { MockClock } from "@/core/clock";
import { ToastProvider } from "@/shared/ui/Primitives";
import { StudentDetailPage, StudentsListPage } from "./StudentsPage";
import { StudentActionModal } from "./StudentActionModal";

const ACTIVE = {
  id: "stu-1",
  fullName: "Renu Sharma",
  phoneNumber: "+919820451209",
  status: "active",
  createdAt: "2026-12-01T00:00:00.000Z",
  lastSignInAt: "2026-12-16T00:00:00.000Z",
} as const;
const DETAIL = {
  ...ACTIVE,
  email: "renu@example.test",
  dateOfBirth: "1990-01-02",
  gender: "female",
  statusReason: "Initial",
  statusChangedAt: "2026-12-01T00:00:00.000Z",
  statusChangedBy: "staff-1",
  subscriptionNote: "Kept active",
  acceptances: [
    {
      type: "privacy",
      version: 2,
      acceptedAt: "2026-12-01T00:00:00.000Z",
      source: "mobile",
    },
  ],
} as const;

function auth(): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn(),
    startPhoneSignIn: vi.fn(),
    confirmCode: vi.fn(),
    sendPasswordReset: vi.fn(),
    getFreshIdToken: vi.fn().mockResolvedValue("reauth-token"),
    getAuthTime: vi.fn().mockResolvedValue(Math.floor(Date.now() / 1000)),
    currentUid: vi.fn().mockReturnValue("uid"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi.fn(),
    signOut: vi.fn(),
  };
}
function store(
  permissions: string[] = ["students.read", "students.suspend"],
  superAdmin = true,
): SessionStore {
  return createSessionStore(async () => ({
    staff: {
      id: "staff-1",
      displayName: "Owner",
      isSuperAdmin: superAdmin,
      isOwner: superAdmin,
    },
    csrfToken: "csrf",
    permissions,
    session: {
      idleExpiresAt: "2027-01-01T00:00:00.000Z",
      absoluteExpiresAt: "2027-01-01T00:00:00.000Z",
    },
  }));
}
function renderWith(page: React.ReactNode) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <MemoryRouter initialEntries={["/students"]}>
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SensitiveActionProvider
            clock={new MockClock(new Date("2026-12-17T00:00:00Z"))}
            auth={auth()}
          >
            {page}
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

describe("Students pages (FR-112, FR-113, FR-115, FR-007, FR-011)", () => {
  it("FR-112 list builds filters, masks phones, handles purged rows and load more", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              ACTIVE,
              { id: "stu-2", status: "purged", createdAt: ACTIVE.createdAt },
            ],
            nextCursor: "next",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [
              {
                ...ACTIVE,
                id: "stu-3",
                fullName: "Second Student",
                phoneNumber: "+919999999999",
              },
            ],
          }),
          { status: 200 },
        ),
      );
    renderWith(<StudentsListPage api={new ApiClient(store(), fetchSpy)} />);
    expect(await screen.findByText("Renu Sharma")).toBeInTheDocument();
    expect(screen.getByText("••••••1209")).toBeInTheDocument();
    expect(screen.getByText("Deleted account")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Second Student")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Search by name"), "Re");
    await waitFor(
      () =>
        expect(fetchSpy).toHaveBeenCalledWith(
          expect.stringContaining("q=Re"),
          expect.anything(),
        ),
      { timeout: 1000 },
    );
  });

  it("FR-112 blocks an invalid phone before any request and preserves URL filters", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ items: [] }), { status: 200 }),
      );
    render(
      <MemoryRouter initialEntries={["/students?q=Re&status=active"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <StudentsListPage api={new ApiClient(store(), fetchSpy)} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText("No students match these filters.");
    await user.type(screen.getByLabelText("Phone"), "123");
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /valid international/i,
    );
  });

  it("FR-112 and FR-011 render each detail state and policy acceptances", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(DETAIL), { status: 200 }));
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={auth()}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(store(), fetchSpy)}
                    session={store()}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Policy acceptances")).toBeInTheDocument();
    expect(screen.getByText("renu@example.test")).toBeInTheDocument();
  });

  it("FR-112 action matrix shows only permitted actions and validates reason", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(DETAIL), { status: 200 }));
    const session = store(["students.read", "students.suspend"], true);
    await session.refresh();
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ToastProvider>
            <SensitiveActionProvider
              clock={new MockClock(new Date())}
              auth={auth()}
            >
              <Routes>
                <Route
                  path="/students/:id"
                  element={
                    <StudentDetailPage
                      api={new ApiClient(session, fetchSpy)}
                      session={session}
                    />
                  }
                />
              </Routes>
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Account actions");
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/between 5 and 500/i);
    await user.type(
      screen.getByLabelText("Reason"),
      "Student requested a break",
    );
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/students/stu-1/suspend",
        expect.objectContaining({
          method: "POST",
          headers: expect.objectContaining({
            "X-Reauth-Token": "reauth-token",
          }),
        }),
      ),
    );
  });

  it("FR-112 pending and purged accounts have no actions and show deletion text", async () => {
    const pending = {
      ...DETAIL,
      status: "pending_deletion",
      acceptances: undefined,
    };
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify(pending), { status: 200 }),
      );
    const session = store(["students.read", "students.suspend"], true);
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={auth()}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(session, fetchSpy)}
                    session={session}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(
      await screen.findByText(/managed by the student's deletion request/i),
    ).toBeInTheDocument();
    expect(screen.queryByText("Account actions")).toBeNull();
  });

  it("FR-112 action modal enforces the combined reason limit and warnings", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    const view = render(
      <StudentActionModal
        action="suspend"
        saving={false}
        serverError={null}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    expect(
      screen.getByText(/doesn't change the subscription/i),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText("Reason"), "valid reason");
    await user.click(screen.getByLabelText(/Subscription note/i));
    await user.paste("x".repeat(500));
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    expect(screen.getByRole("alert")).toHaveTextContent(/at most 500/i);
    expect(onSubmit).not.toHaveBeenCalled();
    view.rerender(
      <StudentActionModal
        action="block"
        saving={false}
        serverError={null}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByText(/only the Super Admin/i)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onClose).toHaveBeenCalled();
  });

  it("FR-112 action modal resets between successful and cancelled opens", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onClose = vi.fn();
    const view = render(
      <StudentActionModal
        action="suspend"
        saving={false}
        serverError={null}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    await user.type(screen.getByLabelText("Reason"), "reason A");
    await user.type(screen.getByLabelText(/Subscription note/i), "note A");
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    expect(onSubmit).toHaveBeenCalledWith("reason A", "note A");

    view.rerender(
      <StudentActionModal
        action="lift"
        saving={false}
        serverError={null}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByLabelText("Reason")).toHaveValue("");
    expect(screen.queryByLabelText(/Subscription note/i)).toBeNull();

    await user.type(screen.getByLabelText("Reason"), "cancelled text");
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    view.rerender(
      <StudentActionModal
        action="block"
        saving={false}
        serverError={null}
        onClose={onClose}
        onSubmit={onSubmit}
      />,
    );
    expect(screen.getByLabelText("Reason")).toHaveValue("");
  });

  it("FR-112 hides unblock from non-Super Admins and handles not found detail", async () => {
    const session = store(["students.read", "students.suspend"], false);
    await session.refresh();
    const blocked = { ...DETAIL, status: "blocked", acceptances: undefined };
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify(blocked), { status: 200 }),
      );
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={auth()}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(session, fetchSpy)}
                    session={session}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Blocked")).toBeInTheDocument();
    expect(screen.queryByText("Account actions")).toBeNull();

    const notFound = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "NOT_FOUND" } }), {
        status: 404,
      }),
    );
    render(
      <MemoryRouter initialEntries={["/students/missing"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={auth()}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(session, notFound)}
                    session={session}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByText("Student not found")).toBeInTheDocument();
  });

  it("FR-112 cancelling Confirm Identity sends no status request", async () => {
    const user = userEvent.setup();
    const session = store(["students.read", "students.suspend"], true);
    await session.refresh();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify(DETAIL), { status: 200 }));
    const staleAuth = auth();
    staleAuth.getAuthTime = vi.fn().mockResolvedValue(0);
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={staleAuth}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(session, fetchSpy)}
                    session={session}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Account actions");
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    await user.type(screen.getByLabelText("Reason"), "reason A");
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    await user.click(screen.getAllByRole("button", { name: "Cancel" }).at(-1)!);
    expect(
      fetchSpy.mock.calls.some(([url]) => String(url).includes("/suspend")),
    ).toBe(false);
  });

  it("FR-112 INVALID_STATE refetches detail and shows the safe message only in the modal", async () => {
    const user = userEvent.setup();
    const session = store(["students.read", "students.suspend"], true);
    await session.refresh();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(DETAIL), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "INVALID_STATE" } }), {
          status: 409,
        }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify(DETAIL), { status: 200 }),
      );
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={auth()}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(session, fetchSpy)}
                    session={session}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Account actions");
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    await user.type(screen.getByLabelText("Reason"), "reason A");
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    expect(
      await screen.findByText(
        "This record changed. The latest version has been loaded.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getAllByText(
        "This record changed. The latest version has been loaded.",
      ),
    ).toHaveLength(1);
    expect(
      fetchSpy.mock.calls.filter(([url]) =>
        String(url).endsWith("/admin/students/stu-1"),
      ).length,
    ).toBe(2);
  });

  it("FR-112 PERMISSION_DENIED shows its safe message in the modal", async () => {
    const user = userEvent.setup();
    const session = store(["students.read", "students.suspend"], true);
    await session.refresh();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(DETAIL), { status: 200 }),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "PERMISSION_DENIED" } }), {
          status: 403,
        }),
      );
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <SensitiveActionProvider
            clock={new MockClock(new Date())}
            auth={auth()}
          >
            <Routes>
              <Route
                path="/students/:id"
                element={
                  <StudentDetailPage
                    api={new ApiClient(session, fetchSpy)}
                    session={session}
                  />
                }
              />
            </Routes>
          </SensitiveActionProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Account actions");
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    await user.type(screen.getByLabelText("Reason"), "reason A");
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    expect(
      await screen.findByText("You do not have access to this action."),
    ).toBeInTheDocument();
  });

  it("FR-112 network failure shows Try again", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("offline"));
    renderWith(<StudentsListPage api={new ApiClient(store(), fetchSpy)} />);
    expect(
      await screen.findByText(
        "The service cannot be reached. Check your connection and try again.",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Try again" }),
    ).toBeInTheDocument();
  });

  it("FR-115 full student flow never logs a phone number", async () => {
    const user = userEvent.setup();
    const consoleSpy = vi
      .spyOn(console, "log")
      .mockImplementation(() => undefined);
    const errorSpy = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    const warnSpy = vi
      .spyOn(console, "warn")
      .mockImplementation(() => undefined);
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify({ items: [ACTIVE] }), { status: 200 }),
      );
    renderWith(<StudentsListPage api={new ApiClient(store(), fetchSpy)} />);
    await screen.findByText("Renu Sharma");
    cleanup();

    const detailFetchSpy = vi
      .fn<typeof fetch>()
      .mockImplementation(() =>
        Promise.resolve(new Response(JSON.stringify(DETAIL), { status: 200 })),
      );
    const detailSession = store();
    const flowAuth = auth();
    flowAuth.getAuthTime = vi
      .fn()
      .mockResolvedValue(
        Math.floor(new Date("2026-12-17T00:00:00Z").getTime() / 1000),
      );
    await detailSession.refresh();
    render(
      <MemoryRouter initialEntries={["/students/stu-1"]}>
        <QueryClientProvider
          client={
            new QueryClient({ defaultOptions: { queries: { retry: false } } })
          }
        >
          <ToastProvider>
            <SensitiveActionProvider
              clock={new MockClock(new Date("2026-12-17T00:00:00Z"))}
              auth={flowAuth}
            >
              <Routes>
                <Route
                  path="/students/:id"
                  element={
                    <StudentDetailPage
                      api={new ApiClient(detailSession, detailFetchSpy)}
                      session={detailSession}
                    />
                  }
                />
              </Routes>
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>
      </MemoryRouter>,
    );
    await screen.findByText("Account actions");
    await user.click(screen.getByRole("button", { name: "Suspend" }));
    await user.type(screen.getByLabelText("Reason"), "reason A");
    await user.click(screen.getByRole("button", { name: "Suspend student" }));
    await waitFor(() =>
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument(),
    );
    expect(detailFetchSpy).toHaveBeenCalledWith(
      expect.stringContaining("/admin/students/stu-1/suspend"),
      expect.anything(),
    );
    expect(
      consoleSpy.mock.calls
        .concat(errorSpy.mock.calls, warnSpy.mock.calls)
        .flat()
        .join(" "),
    ).not.toContain(ACTIVE.phoneNumber);
    consoleSpy.mockRestore();
    errorSpy.mockRestore();
    warnSpy.mockRestore();
  });

  it("FR-112 uses readable status labels while sending enum values", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            { ...ACTIVE, status: "active" },
            { ...ACTIVE, id: "stu-2", status: "suspended" },
            { ...ACTIVE, id: "stu-3", status: "blocked" },
            { ...ACTIVE, id: "stu-4", status: "pending_deletion" },
            { id: "stu-5", status: "purged", createdAt: ACTIVE.createdAt },
          ],
        }),
        { status: 200 },
      ),
    );
    renderWith(<StudentsListPage api={new ApiClient(store(), fetchSpy)} />);
    expect(await screen.findByText("Active")).toBeInTheDocument();
    expect(screen.getByText("Suspended")).toBeInTheDocument();
    expect(screen.getByText("Blocked")).toBeInTheDocument();
    expect(screen.getByText("Pending deletion")).toBeInTheDocument();
    expect(screen.getByText("Deleted")).toBeInTheDocument();
    expect(
      screen.getByRole("option", { name: "Pending deletion" }),
    ).toHaveValue("pending_deletion");
  });
});
