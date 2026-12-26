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
  it("FR-128 renders FAQ categories list and form", async () => {
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify(CATEGORIES), { status: 200 }),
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
  });

  it("FR-129 renders FAQs and opens Markdown editor with live preview", async () => {
    const user = userEvent.setup();
    const clock = new MockClock(new Date(1100 * 1000));
    const fetchSpy = vi.fn<typeof fetch>().mockImplementation(async (input) => {
      const url = String(input);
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
  });
});
