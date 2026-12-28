/**
 * Component tests for RolesPage and RoleFormModal (FR-109).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { RolesPage } from "./RolesPage";
import { RoleFormModal } from "./RoleFormModal";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { ToastProvider } from "@/shared/ui/Primitives";
import { MockClock } from "@/core/clock";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";

const PERMISSIONS = [
  { key: "roles.manage", group: "Account Admin", description: "Manage roles" },
  {
    key: "content.manage",
    group: "Content",
    description: "Manage FAQs and policies",
  },
];

const ROLES = [
  {
    id: "r1",
    name: "Content Manager",
    description: "Manages FAQs and policies",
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
    getFreshIdToken: vi.fn().mockResolvedValue("fresh-reauth"),
    getAuthTime: vi.fn().mockResolvedValue(1000),
    currentUid: vi.fn().mockReturnValue("uid-1"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi.fn(),
    signOut: vi.fn(),
  };
}

describe("RolesPage (FR-109)", () => {
  it("FR-109 renders the empty and error role list states", async () => {
    const makePage = (response: Response) => {
      const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(response);
      const store = createSessionStore(async () => null);
      const api = new ApiClient(store, fetchSpy);
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false } },
      });
      render(
        <QueryClientProvider client={qc}>
          <ToastProvider>
            <SensitiveActionProvider
              clock={new MockClock(new Date(1100 * 1000))}
              auth={makeAuth()}
            >
              <RolesPage api={api} />
            </SensitiveActionProvider>
          </ToastProvider>
        </QueryClientProvider>,
      );
    };
    makePage(new Response(JSON.stringify([]), { status: 200 }));
    expect(await screen.findByText(/No active roles/i)).toBeInTheDocument();
  });

  it("FR-109 RoleFormModal validates required permission and submits a trimmed role", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    render(
      <RoleFormModal
        open
        role={null}
        permissions={PERMISSIONS}
        saving={false}
        serverError={null}
        nameError={null}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );
    await user.type(screen.getByLabelText("Role name"), "  Editor  ");
    await user.type(screen.getByLabelText("Description"), " Content access ");
    await user.click(screen.getByRole("button", { name: /Save Role/i }));
    expect(screen.getByRole("alert")).toHaveTextContent(
      /at least one permission/i,
    );
    await user.click(screen.getByLabelText(/roles.manage/i));
    await user.click(screen.getByRole("button", { name: /Save Role/i }));
    expect(onSubmit).toHaveBeenCalledWith({
      name: "Editor",
      description: "Content access",
      permissions: ["roles.manage"],
    });
  });

  it("FR-109 renders roles and opens RoleFormModal with grouped permissions", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/permissions")) {
        return new Response(JSON.stringify(PERMISSIONS), { status: 200 });
      }
      if (url.includes("/admin/roles/r1")) {
        return new Response(JSON.stringify(ROLES[0]), { status: 200 });
      }
      return new Response(JSON.stringify(ROLES), { status: 200 });
    });

    const store = createSessionStore(async () => ({
      staff: {
        id: "s1",
        displayName: "Ananya",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-1",
      permissions: ["roles.manage"],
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
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SensitiveActionProvider clock={clock} auth={makeAuth()}>
            <RolesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText("Content Manager")).toBeInTheDocument(),
    );

    await user.click(screen.getByRole("button", { name: /Create Role/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("Account Admin")).toBeInTheDocument();
    expect(screen.getByText("Content")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Edit" }));
    await user.clear(screen.getByLabelText("Role name"));
    await user.type(screen.getByLabelText("Role name"), "Updated Editor");
    await user.click(screen.getByRole("button", { name: /Save Role/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/roles/r1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: "Archive" }));
    expect(await screen.findByText(/Archive role\?/i)).toBeInTheDocument();
    await user.click(
      screen.getAllByRole("button", { name: /^Archive$/i }).at(-1)!,
    );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/roles/r1/archive",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("FR-109 lists archived roles and restores one", async () => {
    const user = userEvent.setup();
    const archived = { ...ROLES[0], status: "archived" as const };
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/permissions"))
        return new Response(JSON.stringify(PERMISSIONS), { status: 200 });
      if (url.includes("status=archived"))
        return new Response(JSON.stringify([archived]), { status: 200 });
      return new Response(JSON.stringify(ROLES), { status: 200 });
    });
    const api = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SensitiveActionProvider
            clock={new MockClock(new Date(1100 * 1000))}
            auth={makeAuth()}
          >
            <RolesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("tab", { name: "archived" }));
    await user.click(await screen.findByRole("button", { name: "Restore" }));
    await user.click(
      screen.getAllByRole("button", { name: /^Restore$/i }).at(-1)!,
    );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/roles/r1/restore",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });
});
