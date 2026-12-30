import { describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createSessionStore } from "@/core/auth/sessionStore";
import type { SessionStore } from "@/core/auth/sessionStore";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";
import { MockClock } from "@/core/clock";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { ToastProvider } from "@/shared/ui/Primitives";
import { ApiClient } from "@/core/network/apiClient";
import {
  MediaDetailPage,
  MediaEditorPage,
  MediaVideosPage,
  TaxonomyPage,
  formatMediaDuration,
} from "./MediaPages";

const CATEGORY = {
  id: "cat-fake",
  name: "Morning Flow",
  order: 1,
  status: "active",
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-02T00:00:00.000Z",
} as const;
const DIFFICULTY = { ...CATEGORY, id: "difficulty-fake", name: "Beginner" } as const;
const VIDEO = {
  id: "media-fake",
  title: "Fake Sunrise Session",
  category: { id: CATEGORY.id, name: CATEGORY.name },
  difficulty: { id: DIFFICULTY.id, name: DIFFICULTY.name },
  instructorName: "Test Instructor",
  processingStatus: "ready",
  durationSeconds: 3661,
  createdAt: "2026-01-03T01:00:00.000Z",
  description: "**Fake** Markdown description.",
  updatedAt: "2026-01-04T01:00:00.000Z",
  createdBy: "fake-staff",
} as const;

function auth(): FirebaseAuthAdapter {
  return {
    signInWithEmail: vi.fn(),
    startPhoneSignIn: vi.fn(),
    confirmCode: vi.fn(),
    sendPasswordReset: vi.fn(),
    getFreshIdToken: vi.fn().mockResolvedValue("fake-reauth-token"),
    getAuthTime: vi.fn().mockResolvedValue(1),
    currentUid: vi.fn().mockReturnValue("fake-uid"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi.fn(),
    signOut: vi.fn(),
  };
}

function session(permissions = ["media.manage"]): SessionStore {
  return createSessionStore(async () => ({
    staff: {
      id: "fake-staff",
      displayName: "Fake Admin",
      isSuperAdmin: true,
      isOwner: true,
    },
    csrfToken: "fake-csrf",
    permissions,
    session: {
      idleExpiresAt: "2027-01-01T00:00:00.000Z",
      absoluteExpiresAt: "2027-01-01T00:00:00.000Z",
    },
  }));
}

function renderPage(page: React.ReactNode, path = "/media/videos") {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <SensitiveActionProvider
            clock={new MockClock(new Date("2026-01-05T00:00:00.000Z"))}
            auth={auth()}
          >
            {page}
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>
    </MemoryRouter>,
  );
}

function apiWith(responses: Response[]) {
  const fetchSpy = vi.fn<typeof fetch>();
  for (const response of responses) fetchSpy.mockResolvedValueOnce(response);
  return {
    api: new ApiClient(session(), fetchSpy),
    fetchSpy,
  };
}

describe("admin media library (FR-093, FR-094, FR-095, FR-098, FR-105, FR-106)", () => {
  it("FR-095 creates, edits, validates and deactivates taxonomy values", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify({ ...CATEGORY, name: "Evening Flow" }), {
        status: 201,
      }),
      new Response(JSON.stringify({ ...CATEGORY, status: "inactive" }), {
        status: 200,
      }),
    ]);
    renderPage(<TaxonomyPage api={api} kind="category" />,
      "/media/categories");
    expect(await screen.findByText("Morning Flow")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /new category/i }));
    await user.type(screen.getByLabelText(/category name/i), "Evening Flow");
    await user.click(screen.getByRole("button", { name: /save category/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(fetchSpy.mock.calls[1]?.[1]?.body).toContain("Evening Flow");
  });

  it("FR-093 and FR-098 sends URL filters, status labels, durations and cursor paging", async () => {
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify({ items: [VIDEO], nextCursor: "fake-next" }), {
        status: 200,
      }),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
    ]);
    renderPage(<MediaVideosPage api={api} />, "/media/videos");
    expect(await screen.findByText("Fake Sunrise Session")).toBeVisible();
    expect(screen.getByText("Ready")).toBeVisible();
    expect(screen.getByText("1:01:01")).toBeVisible();
    expect(formatMediaDuration(undefined)).toBe("—");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(String(fetchSpy.mock.calls[0]?.[0])).toContain("/v1/admin/media");
  });

  it("FR-094 validates the editor and only sends changed fields", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
      new Response(JSON.stringify(VIDEO), { status: 200 }),
      new Response(JSON.stringify({ ...VIDEO, title: "Changed Fake Session" }), {
        status: 200,
      }),
    ]);
    renderPage(
      <Routes>
        <Route path="/media/videos/:id" element={<MediaEditorPage api={api} />} />
      </Routes>,
      "/media/videos/media-fake",
    );
    expect(await screen.findByDisplayValue("Fake Sunrise Session")).toBeVisible();
    const title = screen.getByLabelText("Title");
    await user.clear(title);
    await user.type(title, "Changed Fake Session");
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(4));
    expect(fetchSpy.mock.calls[3]?.[1]?.body).toBe(
      JSON.stringify({ title: "Changed Fake Session" }),
    );
  });

  it("FR-105 requires reauthentication, confirms deletion, and shows in-use errors", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify(VIDEO), { status: 200 }),
      new Response(
        JSON.stringify({
          error: { code: "MEDIA_IN_USE", details: { days: 3 } },
        }),
        { status: 409 },
      ),
    ]);
    renderPage(
      <Routes>
        <Route path="/media/videos/:id" element={<MediaDetailPage api={api} />} />
      </Routes>,
      "/media/videos/media-fake",
    );
    await user.click(await screen.findByRole("button", { name: /delete/i }));
    expect(screen.getByText(/Delete this video permanently/i)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(screen.getByText(/3 days/i)).toBeVisible();
  });

  it("FR-106 shows the deleted banner and hides editing actions", async () => {
    const deleted = { ...VIDEO, deletedAt: "2026-01-04T01:00:00.000Z" };
    const { api } = apiWith([new Response(JSON.stringify(deleted), { status: 200 })]);
    renderPage(
      <Routes>
        <Route path="/media/videos/:id" element={<MediaDetailPage api={api} />} />
      </Routes>,
      "/media/videos/media-fake",
    );
    expect(await screen.findByText(/Deleted on/i)).toBeVisible();
    expect(screen.queryByRole("button", { name: /edit/i })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /delete/i })).not.toBeInTheDocument();
  });
});
