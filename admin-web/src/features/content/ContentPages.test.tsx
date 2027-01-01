/**
 * Property & component tests for Content screens (FR-128, FR-129, FR-130, FR-131).
 * Property 5: FAQ lifecycle offers only allowed transitions.
 */

import { describe, it, expect, vi } from "vitest";
import fc from "fast-check";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { availableFaqActions, type FaqStatus } from "./api";
import { FaqCategoriesPage } from "./FaqCategoriesPage";
import { FaqsPage } from "./FaqsPage";
import { PoliciesPage } from "./PoliciesPage";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { ToastProvider } from "@/shared/ui/Primitives";
import { MockClock } from "@/core/clock";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";
import type { FirebaseAuthAdapter } from "@/core/auth/firebaseAuth";

const CATEGORIES = [
  {
    id: "cat-1",
    name: "Daily Premieres & Attendance",
    order: 1,
    status: "active",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
  },
];

const FAQS = [
  {
    id: "faq-1",
    categoryId: "cat-1",
    question: "How does daily premiere attendance work?",
    answer: "Watch **today's** session before midnight IST.",
    order: 1,
    status: "published",
    publishedAt: "2026-12-02T10:00:00.000Z",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-02T10:00:00.000Z",
  },
  {
    id: "faq-2",
    categoryId: "cat-1",
    question: "Archived question example",
    answer: "No longer shown.",
    order: 2,
    status: "archived",
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-02T10:00:00.000Z",
  },
];

const POLICIES = [
  {
    type: "terms",
    version: 2,
    title: "Terms of Service",
    status: "published",
    publishedAt: "2026-11-12T04:45:00.000Z",
    createdAt: "2026-11-12T04:45:00.000Z",
    updatedAt: "2026-11-12T04:45:00.000Z",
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

describe("FAQ lifecycle Property 5 (FR-129)", () => {
  it("FR-129 Property 5: availableFaqActions matches exact lifecycle transitions", () => {
    fc.assert(
      fc.property(
        fc.constantFrom<FaqStatus>("draft", "published", "archived"),
        (status) => {
          const actions = availableFaqActions(status);
          if (status === "draft") {
            expect(actions).toEqual(["publish", "archive"]);
          } else if (status === "published") {
            expect(actions).toEqual(["unpublish", "archive"]);
          } else {
            expect(actions).toEqual([]);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});

describe("Content pages (FR-128, FR-129, FR-130, FR-131)", () => {
  it("FR-128 shows the empty category state and validates category input", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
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
            <FaqCategoriesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText(/No FAQ categories yet/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Save Category/i }));
    expect(
      screen.getByText(/Category name must be between/i),
    ).toBeInTheDocument();
  });

  it("FR-129 shows a safe error state when the FAQ query fails", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "NETWORK_ERROR" } }), {
        status: 503,
      }),
    );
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
            <FaqsPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(
      await screen.findByText(/Something went wrong/i),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Try again/i }),
    ).toBeInTheDocument();
  });

  it("FR-130 shows the empty policies state when no policy versions exist", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(JSON.stringify([]), { status: 200 }));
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
            <PoliciesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    expect(await screen.findAllByText(/Not yet published/i)).not.toHaveLength(
      0,
    );
  });

  it("FR-128 renders FAQ categories list and form", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input) =>
        String(input).includes("/faq-categories/cat-1")
          ? new Response(JSON.stringify(CATEGORIES[0]), { status: 200 })
          : new Response(JSON.stringify(CATEGORIES), { status: 200 }),
      );
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SensitiveActionProvider clock={clock} auth={makeAuth()}>
            <FaqCategoriesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(
        screen.getByText("Daily Premieres & Attendance"),
      ).toBeInTheDocument(),
    );
    expect(screen.getByLabelText(/Category name/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Category name/i), "New Topic");
    await user.click(screen.getByRole("button", { name: /Save Category/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/faq-categories",
        expect.objectContaining({ method: "POST" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /^Edit$/i }));
    await user.click(screen.getByRole("button", { name: /Clear \/ New/i }));
    await user.click(screen.getByRole("button", { name: /^Edit$/i }));
    await user.clear(screen.getByLabelText(/Category name/i));
    await user.type(
      screen.getByLabelText(/Category name/i),
      "Updated Category",
    );
    await user.click(screen.getByRole("button", { name: /Save Changes/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/faq-categories/cat-1",
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /Archive/i }));
    await user.click(
      screen.getAllByRole("button", { name: /^Archive$/i }).at(-1)!,
    );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/faq-categories/cat-1/archive",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("FR-129 renders FAQs and opens Markdown editor with live preview", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/faqs/faq-1/unpublish")) {
        return new Response(JSON.stringify({ ...FAQS[0], status: "draft" }), {
          status: 200,
        });
      }
      if (url.includes("/admin/faq-categories")) {
        return new Response(JSON.stringify(CATEGORIES), { status: 200 });
      }
      return new Response(JSON.stringify(FAQS), { status: 200 });
    });
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SensitiveActionProvider clock={clock} auth={makeAuth()}>
            <FaqsPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(
        screen.getByText("How does daily premiere attendance work?"),
      ).toBeInTheDocument(),
    );

    await user.click(screen.getAllByRole("button", { name: /^Edit$/i })[0]!);
    expect(screen.getByText(/Live Student App Preview/i)).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: /Unpublish/i }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Unpublish/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/faqs/faq-1/unpublish",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("FR-129 creates a FAQ draft after validating the editor fields", async () => {
    const user = userEvent.setup();
    const created = { ...FAQS[0], id: "faq-new", status: "draft" };
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockImplementation(async (input, init) => {
        const url = String(input);
        if (url.includes("/admin/faq-categories")) {
          return new Response(JSON.stringify(CATEGORIES), { status: 200 });
        }
        if (url.endsWith("/admin/faqs") && init?.method !== "POST") {
          return new Response(JSON.stringify(FAQS), { status: 200 });
        }
        return new Response(JSON.stringify(created), { status: 200 });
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
            <FaqsPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("button", { name: /New FAQ/i }));
    await user.click(screen.getByRole("button", { name: /Save FAQ/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /Question must be/i,
    );
    await user.type(
      screen.getByLabelText("Question"),
      "How do I practice safely?",
    );
    await user.type(
      screen.getByLabelText("Answer body"),
      "Use a comfortable pace.",
    );
    await user.click(screen.getByRole("button", { name: /Save FAQ/i }));
    await user.click(screen.getByRole("button", { name: /Save FAQ/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        "/v1/admin/faqs",
        expect.objectContaining({ method: "POST" }),
      ),
    );
  });

  it("FR-130 lists all 5 policy types and opens read-only published viewer", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/versions/")) {
        return new Response(
          JSON.stringify({
            type: "terms",
            version: 2,
            title: "Terms of Service",
            body: "# Terms\n\nWelcome.",
            publishedAt: "2026-11-12T04:45:00.000Z",
          }),
          { status: 200 },
        );
      }
      if (url.includes("/drafts")) {
        return new Response(
          JSON.stringify({
            type: "terms",
            version: 3,
            title: "Terms of Service",
            status: "draft",
            body: "# Draft",
            createdAt: "2026-11-12T04:45:00.000Z",
            updatedAt: "2026-11-12T04:45:00.000Z",
          }),
          { status: 200 },
        );
      }
      return new Response(JSON.stringify(POLICIES), { status: 200 });
    });

    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <QueryClientProvider client={qc}>
        <ToastProvider>
          <SensitiveActionProvider clock={clock} auth={makeAuth()}>
            <PoliciesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );

    await waitFor(() =>
      expect(screen.getByText("Privacy Policy")).toBeInTheDocument(),
    );
    expect(
      screen.getByText("Refund & Cancellation Policy"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Yoga Safety & Medical Disclaimer"),
    ).toBeInTheDocument();
    expect(screen.getByText("Parental Consent Policy")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /View Published/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(
      screen.getByText(/Active Published Version · Immutable/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Close dialog/i }));
    await user.click(
      screen.getAllByRole("button", { name: /New Blank Draft/i })[0]!,
    );
    expect(await screen.findByText(/Edit Draft/i)).toBeInTheDocument();
  });

  it("FR-130 validates, saves and discards an existing policy draft", async () => {
    const user = userEvent.setup();
    const draft = {
      type: "terms",
      version: 3,
      title: "Terms draft",
      status: "draft",
      body: "# Draft body",
      createdAt: "2026-11-12T04:45:00.000Z",
      updatedAt: "2026-11-12T04:45:00.000Z",
    };
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/admin/policies") && url.includes("/draft")) {
        return new Response(JSON.stringify(draft), { status: 200 });
      }
      return new Response(JSON.stringify([draft]), { status: 200 });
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
            <PoliciesPage api={api} />
          </SensitiveActionProvider>
        </ToastProvider>
      </QueryClientProvider>,
    );
    await user.click(
      await screen.findByRole("button", { name: /Edit Draft/i }),
    );
    const title = screen.getByLabelText("Policy title");
    await user.clear(title);
    await user.click(screen.getByRole("button", { name: /Save Draft/i }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      /between 2 and 120/i,
    );
    await user.type(title, "Updated terms");
    await user.click(screen.getByRole("button", { name: /Save Draft/i }));
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/v1/admin/policies/terms/draft"),
        expect.objectContaining({ method: "PATCH" }),
      ),
    );
    await user.click(screen.getByRole("button", { name: /Discard Draft/i }));
    await user.click(
      screen.getAllByRole("button", { name: /^Discard Draft$/i })[1]!,
    );
    await waitFor(() =>
      expect(fetchSpy).toHaveBeenCalledWith(
        expect.stringContaining("/v1/admin/policies/terms/draft"),
        expect.objectContaining({ method: "DELETE" }),
      ),
    );
  });
});
