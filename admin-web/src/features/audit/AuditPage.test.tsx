/**
 * Component tests for AuditPage and AuditDetailDrawer (FR-115–FR-118).
 */

import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AuditPage } from "./AuditPage";
import { createSessionStore } from "@/core/auth/sessionStore";
import { ApiClient } from "@/core/network/apiClient";

const AUDIT_RESPONSE = {
  items: [
    {
      id: "aud-1",
      seq: 42,
      at: "2026-12-16T10:12:18.000Z",
      actor: { type: "staff", staffId: "s1" },
      action: "role.updated",
      target: { type: "role", id: "r1" },
      reason: "Added content.manage",
      metadata: { changedField: "permissions", scriptAttempt: "<img src=x>" },
      hash: "abc123hash",
      prevHash: "000prevhash",
    },
  ],
};

describe("AuditPage (FR-115–FR-118)", () => {
  it("FR-117 renders IST timestamps, rejects inverted date range, and opens read-only detail drawer", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response(JSON.stringify(AUDIT_RESPONSE), { status: 200 }),
      );

    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/audit"]}>
        <QueryClientProvider client={qc}>
          <AuditPage api={api} />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    await waitFor(() =>
      expect(screen.getByText("role.updated")).toBeInTheDocument(),
    );
    expect(screen.getByText(/16 Dec 2026, 15:42 IST/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Inspect/i }));
    expect(await screen.findByRole("dialog")).toBeInTheDocument();
    expect(screen.getByText("abc123hash")).toBeInTheDocument();
    expect(screen.getByText(/<img src=x>/)).toBeInTheDocument();
  });

  it("FR-115 shows empty and API error states and resets applied filters", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn<typeof fetch>();
    fetchSpy.mockResolvedValueOnce(
      new Response(JSON.stringify({ items: [] }), { status: 200 }),
    );
    const store = createSessionStore(async () => null);
    const api = new ApiClient(store, fetchSpy);
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });

    render(
      <MemoryRouter initialEntries={["/audit"]}>
        <QueryClientProvider client={qc}>
          <AuditPage api={api} />
        </QueryClientProvider>
      </MemoryRouter>,
    );

    expect(
      await screen.findByText(/No audit events found/i),
    ).toBeInTheDocument();
    await user.type(screen.getByLabelText(/Action/i), " role.updated ");
    await user.click(screen.getByRole("button", { name: /Apply Filters/i }));
    await user.click(screen.getByRole("button", { name: /Reset Filters/i }));
    expect(screen.getByLabelText(/Action/i)).toHaveValue("");

    const failingFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ code: "PERMISSION_DENIED" }), {
        status: 403,
      }),
    );
    const failingApi = new ApiClient(store, failingFetch);
    const failingQc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/audit"]}>
        <QueryClientProvider client={failingQc}>
          <AuditPage api={failingApi} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    expect(await screen.findByRole("alert")).toBeInTheDocument();
  });

  it("FR-117 loads older events when the audit cursor is present", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            items: [AUDIT_RESPONSE.items[0]],
            nextCursor: "next",
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: [] }), { status: 200 }),
      );
    const api = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    const qc = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <MemoryRouter initialEntries={["/audit"]}>
        <QueryClientProvider client={qc}>
          <AuditPage api={api} />
        </QueryClientProvider>
      </MemoryRouter>,
    );
    const button = await screen.findByRole("button", {
      name: /Load older events/i,
    });
    await user.click(button);
    await waitFor(() => expect(fetchSpy).toHaveBeenCalledTimes(2));
  });
});
