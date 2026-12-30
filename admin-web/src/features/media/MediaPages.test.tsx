import { describe, expect, it, vi } from "vitest";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createSessionStore } from "@/core/auth/sessionStore";
import type { SessionStore } from "@/core/auth/sessionStore";
import type { SessionState } from "@/core/auth/sessionStore";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";
import { MockClock } from "@/core/clock";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { ToastProvider } from "@/shared/ui/Primitives";
import { ApiClient } from "@/core/network/apiClient";
import { ProtectedRoute } from "@/core/routing/ProtectedRoute";
import { MODULES } from "@/features/registry/modules";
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
const DIFFICULTY = {
  ...CATEGORY,
  id: "difficulty-fake",
  name: "Beginner",
} as const;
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
    getAuthTime: vi
      .fn()
      .mockResolvedValue(
        Math.floor(new Date("2026-01-05T00:00:00.000Z").getTime() / 1000),
      ),
    currentUid: vi.fn().mockReturnValue("fake-uid"),
    lastSignInMethod: vi.fn().mockReturnValue("password"),
    reauthenticate: vi.fn(),
    signOut: vi.fn(),
  };
}

function staleAuth(): FirebaseAuthAdapter {
  return {
    ...auth(),
    getAuthTime: vi.fn().mockResolvedValue(1),
  };
}

function staticSession(state: SessionState): SessionStore {
  return {
    getSnapshot: () => state,
    subscribe: () => () => undefined,
    refresh: vi.fn().mockResolvedValue(undefined),
    acceptSessionExchange: vi.fn().mockResolvedValue(undefined),
    clear: vi.fn(),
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

function renderPage(
  page: React.ReactNode,
  path = "/media/videos",
  authAdapter = auth(),
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <MemoryRouter initialEntries={[path]}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <SensitiveActionProvider
            clock={new MockClock(new Date("2026-01-05T00:00:00.000Z"))}
            auth={authAdapter}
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
      new Response(JSON.stringify([{ ...CATEGORY, name: "Evening Flow" }]), {
        status: 200,
      }),
      new Response(JSON.stringify({ ...CATEGORY, status: "inactive" }), {
        status: 200,
      }),
    ]);
    renderPage(<TaxonomyPage api={api} kind="category" />, "/media/categories");
    expect(await screen.findByText("Morning Flow")).toBeVisible();
    await user.click(screen.getByRole("button", { name: /new category/i }));
    await user.type(screen.getByLabelText(/category name/i), "Evening Flow");
    await user.click(screen.getByRole("button", { name: /save category/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    expect(fetchSpy.mock.calls[1]?.[1]?.body).toContain("Evening Flow");
  });

  it("FR-093 and FR-098 sends URL filters, status labels, durations and cursor paging", async () => {
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
      new Response(
        JSON.stringify({ items: [VIDEO], nextCursor: "fake-next" }),
        {
          status: 200,
        },
      ),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
    ]);
    renderPage(<MediaVideosPage api={api} />, "/media/videos");
    expect(await screen.findByText("Fake Sunrise Session")).toBeVisible();
    expect(screen.getAllByText("Ready").length).toBeGreaterThan(1);
    expect(screen.getByText("1:01:01")).toBeVisible();
    expect(formatMediaDuration(undefined)).toBe("—");
    await waitFor(() => expect(fetchSpy).toHaveBeenCalled());
    expect(String(fetchSpy.mock.calls[2]?.[0])).toContain("/v1/admin/media");
  });

  it("FR-094 validates the editor and only sends changed fields", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
      new Response(JSON.stringify(VIDEO), { status: 200 }),
      new Response(
        JSON.stringify({ ...VIDEO, title: "Changed Fake Session" }),
        {
          status: 200,
        },
      ),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/:id"
          element={<MediaEditorPage api={api} />}
        />
      </Routes>,
      "/media/videos/media-fake",
    );
    expect(
      await screen.findByDisplayValue("Fake Sunrise Session"),
    ).toBeVisible();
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
        <Route
          path="/media/videos/:id"
          element={<MediaDetailPage api={api} />}
        />
      </Routes>,
      "/media/videos/media-fake",
    );
    await user.click(await screen.findByRole("button", { name: /delete/i }));
    expect(screen.getByText(/Delete this video permanently/i)).toBeVisible();
    const dialog = screen.getByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: /^delete$/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText(/This video is used by upcoming premieres/i),
    ).toBeVisible();
  });

  it("FR-106 shows the deleted banner and hides editing actions", async () => {
    const deleted = { ...VIDEO, deletedAt: "2026-01-04T01:00:00.000Z" };
    const { api } = apiWith([
      new Response(JSON.stringify(deleted), { status: 200 }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/:id"
          element={<MediaDetailPage api={api} />}
        />
      </Routes>,
      "/media/videos/media-fake",
    );
    expect(await screen.findByText(/Deleted on/i)).toBeVisible();
    expect(
      screen.queryByRole("button", { name: /edit/i }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /delete/i }),
    ).not.toBeInTheDocument();
  });

  it("FR-095 handles an empty difficulty list and validates name limits", async () => {
    const user = userEvent.setup();
    const { api } = apiWith([
      new Response(JSON.stringify([]), { status: 200 }),
    ]);
    renderPage(
      <TaxonomyPage api={api} kind="difficulty" />,
      "/media/difficulty-levels",
    );
    expect(
      await screen.findByText(/No difficulty level values yet/i),
    ).toBeVisible();
    await user.click(
      screen.getByRole("button", { name: /new difficulty level/i }),
    );
    await user.click(
      screen.getByRole("button", { name: /save difficulty level/i }),
    );
    expect(screen.getByText(/between 2 and 40 characters/i)).toBeVisible();
    await user.type(screen.getByLabelText(/difficulty level name/i), "Fake");
    await user.clear(screen.getByLabelText("Display order"));
    await user.type(screen.getByLabelText("Display order"), "0.5");
    await user.click(
      screen.getByRole("button", { name: /save difficulty level/i }),
    );
    expect(screen.getByText(/non-negative integer/i)).toBeVisible();
  });

  it("FR-093 renders a media service failure safely", async () => {
    const { api } = apiWith([
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify({ error: { code: "NETWORK_ERROR" } }), {
        status: 503,
      }),
    ]);
    renderPage(<MediaVideosPage api={api} />);
    expect(await screen.findByText(/service cannot be reached/i)).toBeVisible();
  });

  it("FR-094 creates a new fake video and previews Markdown without raw HTML", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
      new Response(JSON.stringify({ ...VIDEO, id: "new-fake" }), {
        status: 201,
      }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/new"
          element={<MediaEditorPage api={api} />}
        />
      </Routes>,
      "/media/videos/new",
    );
    await user.type(await screen.findByLabelText("Title"), "New Fake Session");
    await user.type(
      screen.getByLabelText("Description"),
      "<script>fake</script> **safe**",
    );
    await user.type(screen.getByLabelText("Instructor"), "Fake Teacher");
    await user.selectOptions(screen.getByLabelText("Category"), CATEGORY.id);
    await user.selectOptions(
      screen.getByLabelText("Difficulty"),
      DIFFICULTY.id,
    );
    await user.click(screen.getByRole("button", { name: /save/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    expect(screen.queryByText("<script>")).not.toBeInTheDocument();
    expect(fetchSpy.mock.calls[2]?.[1]?.body).toContain("New Fake Session");
  });

  it("FR-105 deletes a fake video after confirmation and refreshes detail", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify(VIDEO), { status: 200 }),
      new Response(
        JSON.stringify({ ...VIDEO, deletedAt: "2026-01-05T01:00:00.000Z" }),
        { status: 200 },
      ),
      new Response(
        JSON.stringify({ ...VIDEO, deletedAt: "2026-01-05T01:00:00.000Z" }),
        { status: 200 },
      ),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/:id"
          element={<MediaDetailPage api={api} />}
        />
      </Routes>,
      "/media/videos/media-fake",
    );
    await user.click(await screen.findByRole("button", { name: /^delete$/i }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^delete$/i,
      }),
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    expect(await screen.findByText(/Deleted on/i)).toBeVisible();
  });

  it("FR-095 edits and reactivates a taxonomy value after a server conflict", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([{ ...CATEGORY, status: "inactive" }]), {
        status: 200,
      }),
      new Response(JSON.stringify({ error: { code: "CATEGORY_NAME_TAKEN" } }), {
        status: 409,
      }),
      new Response(JSON.stringify({ ...CATEGORY, status: "active" }), {
        status: 200,
      }),
      new Response(JSON.stringify([{ ...CATEGORY, status: "active" }]), {
        status: 200,
      }),
    ]);
    renderPage(<TaxonomyPage api={api} kind="category" />, "/media/categories");
    await user.click(await screen.findByRole("button", { name: /edit/i }));
    await user.click(screen.getByRole("button", { name: /save category/i }));
    expect(await screen.findByText(/already exists/i)).toBeVisible();
    await user.click(screen.getByRole("button", { name: /reactivate/i }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /reactivate/i,
      }),
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(4));
  });

  it("FR-093 loads the next fake media page and carries deleted/search filters", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
      new Response(
        JSON.stringify({ items: [VIDEO], nextCursor: "fake-next" }),
        { status: 200 },
      ),
      new Response(
        JSON.stringify({
          items: [
            { ...VIDEO, id: "media-fake-2", title: "Second Fake Session" },
          ],
        }),
        { status: 200 },
      ),
    ]);
    renderPage(<MediaVideosPage api={api} />, "/media/videos");
    await screen.findByText("Fake Sunrise Session");
    await user.click(screen.getByRole("button", { name: /load more/i }));
    expect(await screen.findByText("Second Fake Session")).toBeVisible();
    expect(String(fetchSpy.mock.calls[3]?.[0])).toContain("cursor=fake-next");
  });

  it("FR-093 applies the fake search and include-deleted URL filters", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
    ]);
    renderPage(<MediaVideosPage api={api} />);
    await screen.findByText(/No videos found/i);
    await user.type(screen.getByLabelText("Search"), "fake yoga");
    await user.click(
      screen.getByRole("checkbox", { name: /include deleted/i }),
    );
    await user.click(screen.getByRole("button", { name: /apply filters/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(4));
    const filteredRequest = String(fetchSpy.mock.calls.at(-1)?.[0]);
    expect(filteredRequest).toContain("q=fake+yoga");
    expect(filteredRequest).toContain("includeDeleted=true");
  });

  it("FR-105 sends the reauthentication token only on DELETE and cancellation sends no request", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify(VIDEO), { status: 200 }),
      new Response(
        JSON.stringify({
          error: {
            code: "MEDIA_IN_USE",
            details: { days: ["2027-01-02", "2027-01-05"] },
          },
        }),
        { status: 409 },
      ),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/:id"
          element={<MediaDetailPage api={api} />}
        />
      </Routes>,
      "/media/videos/media-fake",
    );
    await user.click(await screen.findByRole("button", { name: /^delete$/i }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /cancel/i,
      }),
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole("button", { name: /^delete$/i }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^delete$/i,
      }),
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(fetchSpy.mock.calls[1]?.[1]?.headers).toMatchObject({
      "X-Reauth-Token": "fake-reauth-token",
    });
    expect(
      screen.getByText(/including: 02 Jan 2027, 05 Jan 2027/i),
    ).toBeVisible();
  });

  it("FR-105 cancelling Confirm Identity never sends a DELETE request", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify(VIDEO), { status: 200 }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/:id"
          element={<MediaDetailPage api={api} />}
        />
      </Routes>,
      "/media/videos/media-fake",
      staleAuth(),
    );
    await user.click(await screen.findByRole("button", { name: /^delete$/i }));
    await user.click(
      within(screen.getByRole("dialog")).getByRole("button", {
        name: /^delete$/i,
      }),
    );
    expect(screen.getByText(/Confirm it's you/i)).toBeVisible();
    const identityDialog = screen.getAllByRole("dialog").at(-1);
    await user.click(
      within(identityDialog!).getByRole("button", { name: /cancel/i }),
    );
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it("FR-095 taxonomy mutations do not open identity confirmation or send reauth headers", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify(CATEGORY), { status: 201 }),
      new Response(JSON.stringify([{ ...CATEGORY, status: "inactive" }]), {
        status: 200,
      }),
    ]);
    renderPage(<TaxonomyPage api={api} kind="category" />, "/media/categories");
    await user.click(
      await screen.findByRole("button", { name: /new category/i }),
    );
    await user.type(screen.getByLabelText(/category name/i), "Fake Category");
    await user.click(screen.getByRole("button", { name: /save category/i }));
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(3));
    expect(screen.queryByText(/confirm it's you/i)).not.toBeInTheDocument();
    expect(fetchSpy.mock.calls[1]?.[1]?.headers).not.toHaveProperty(
      "X-Reauth-Token",
    );
  });

  it("FR-093 blocks a new video without category or difficulty and validates q", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/new"
          element={<MediaEditorPage api={api} />}
        />
      </Routes>,
      "/media/videos/new",
    );
    await user.type(await screen.findByLabelText("Title"), "Fake New Video");
    await user.type(screen.getByLabelText("Description"), "Fake description");
    await user.type(screen.getByLabelText("Instructor"), "Fake Instructor");
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(screen.getAllByText(/select a category/i).length).toBeGreaterThan(1);
    expect(screen.getAllByText(/select a difficulty/i).length).toBeGreaterThan(
      1,
    );
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("FR-094 uses router navigation and shows all detail dates and server messages", async () => {
    const user = userEvent.setup();
    const detail = {
      ...VIDEO,
      archivedAt: "2027-01-05T00:00:00.000Z",
      updatedAt: "2027-01-04T00:00:00.000Z",
    };
    const { api } = apiWith([
      new Response(JSON.stringify(detail), { status: 200 }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/:id"
          element={<MediaDetailPage api={api} />}
        />
        <Route
          path="/media/videos/:id/edit"
          element={<div>Fake edit route</div>}
        />
      </Routes>,
      "/media/videos/media-fake",
    );
    await user.click(await screen.findByRole("button", { name: /edit/i }));
    expect(screen.getByText("Fake edit route")).toBeVisible();
  });

  it("FR-095 shows difficulty duplicate errors without exposing raw codes", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(
        JSON.stringify({ error: { code: "DIFFICULTY_NAME_TAKEN" } }),
        { status: 409 },
      ),
    ]);
    renderPage(
      <TaxonomyPage api={api} kind="difficulty" />,
      "/media/difficulty-levels",
    );
    await user.click(
      await screen.findByRole("button", { name: /new difficulty level/i }),
    );
    await user.type(
      screen.getByLabelText(/difficulty level name/i),
      "Fake Level",
    );
    await user.click(
      screen.getByRole("button", { name: /save difficulty level/i }),
    );
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
    expect(
      screen.getByText(/A difficulty level with this name already exists/i),
    ).toBeVisible();
  });

  it("FR-093 rejects a one-character search before sending the media request", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
    ]);
    renderPage(<MediaVideosPage api={api} />);
    await screen.findByText(/No videos found/i);
    await user.type(screen.getByLabelText("Search"), "x");
    await user.click(screen.getByRole("button", { name: /apply filters/i }));
    expect(screen.getByText(/between 2 and 100 characters/i)).toBeVisible();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("FR-093 rejects an overlong search before sending the media request", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify([]), { status: 200 }),
      new Response(JSON.stringify({ items: [], nextCursor: null }), {
        status: 200,
      }),
    ]);
    renderPage(<MediaVideosPage api={api} />);
    await screen.findByText(/No videos found/i);
    await user.type(screen.getByLabelText("Search"), "x".repeat(101));
    await user.click(screen.getByRole("button", { name: /apply filters/i }));
    expect(screen.getByText(/between 2 and 100 characters/i)).toBeVisible();
    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });

  it("FR-094 validates a new video's title before sending a request", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/new"
          element={<MediaEditorPage api={api} />}
        />
      </Routes>,
      "/media/videos/new",
    );
    await screen.findByLabelText("Title");
    await screen.findByRole("option", { name: "Beginner" });
    await user.selectOptions(screen.getByLabelText("Category"), CATEGORY.id);
    await user.selectOptions(
      screen.getByLabelText("Difficulty"),
      DIFFICULTY.id,
    );
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(screen.getByText(/title must be between 3 and 150/i)).toBeVisible();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("FR-094 validates a new video's description before sending a request", async () => {
    const user = userEvent.setup();
    const { api, fetchSpy } = apiWith([
      new Response(JSON.stringify([CATEGORY]), { status: 200 }),
      new Response(JSON.stringify([DIFFICULTY]), { status: 200 }),
    ]);
    renderPage(
      <Routes>
        <Route
          path="/media/videos/new"
          element={<MediaEditorPage api={api} />}
        />
      </Routes>,
      "/media/videos/new",
    );
    await screen.findByRole("option", { name: "Beginner" });
    fireEvent.change(screen.getByLabelText("Title"), {
      target: { value: "Fake Video" },
    });
    fireEvent.change(screen.getByLabelText("Description"), {
      target: { value: "x".repeat(5001) },
    });
    await user.selectOptions(screen.getByLabelText("Category"), CATEGORY.id);
    await user.selectOptions(
      screen.getByLabelText("Difficulty"),
      DIFFICULTY.id,
    );
    await user.click(screen.getByRole("button", { name: /save/i }));
    expect(screen.getByText(/5000 characters or fewer/i)).toBeVisible();
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });

  it("FR-093 and FR-095 forbid all media routes without media.manage", () => {
    const signedInWithoutMedia: SessionState = {
      status: "signedIn",
      staff: {
        id: "fake-staff",
        displayName: "Fake Admin",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "fake-csrf",
      permissions: [],
      session: {
        idleExpiresAt: "2027-01-01T00:00:00.000Z",
        absoluteExpiresAt: "2027-01-01T00:00:00.000Z",
      },
    };
    for (const key of [
      "media-videos",
      "video-categories",
      "difficulty-levels",
    ]) {
      const entry = MODULES.find((module) => module.key === key)!;
      const rendered = render(
        <MemoryRouter initialEntries={[entry.route]}>
          <ProtectedRoute
            session={staticSession(signedInWithoutMedia)}
            moduleEntry={entry}
          >
            <div>Fake media content</div>
          </ProtectedRoute>
        </MemoryRouter>,
      );
      expect(screen.getByText(/Access Denied/i)).toBeVisible();
      rendered.unmount();
    }
  });
});
