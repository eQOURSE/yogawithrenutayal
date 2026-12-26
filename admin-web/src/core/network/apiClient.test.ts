/**
 * Unit tests for ApiClient (FR-110, FR-111).
 */

import { describe, it, expect, vi } from "vitest";
import { ApiClient } from "./apiClient";
import { createSessionStore } from "@/core/auth/sessionStore";
import { SafeApiError } from "@/core/errors";

describe("ApiClient (FR-110, FR-111)", () => {
  it("FR-110 attaches credentials, X-Request-Id, X-CSRF-Token on mutations, and X-Reauth-Token when provided", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      }),
    );

    const store = createSessionStore(async () => ({
      staff: {
        id: "stf-1",
        displayName: "Ananya",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-xyz",
      permissions: ["roles.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    await store.refresh();

    const client = new ApiClient(store, fetchSpy);
    await client.request({
      method: "POST",
      path: "/admin/roles",
      body: {
        name: "Editor",
        description: "desc",
        permissions: ["content.manage"],
      },
      reauthToken: "reauth-123",
    });

    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0]!;
    expect(url).toBe("/v1/admin/roles");
    expect(init?.credentials).toBe("include");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-CSRF-Token"]).toBe("csrf-xyz");
    expect(headers["X-Reauth-Token"]).toBe("reauth-123");
    expect(headers["X-Request-Id"]).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("FR-111 clears SessionStore on STAFF_SESSION_INVALID and preserves Retry-After on RATE_LIMITED", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: {
              code: "STAFF_SESSION_INVALID",
              message: "raw backend msg",
            },
          }),
          { status: 401, headers: { "Content-Type": "application/json" } },
        ),
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "RATE_LIMITED", message: "slow down" },
          }),
          {
            status: 429,
            headers: {
              "Content-Type": "application/json",
              "Retry-After": "102",
            },
          },
        ),
      );

    const store = createSessionStore(async () => ({
      staff: {
        id: "stf-1",
        displayName: "Ananya",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-xyz",
      permissions: ["roles.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    await store.refresh();

    const client = new ApiClient(store, fetchSpy);

    await expect(
      client.request({ method: "GET", path: "/admin/roles" }),
    ).rejects.toBeInstanceOf(SafeApiError);
    expect(store.getSnapshot().status).toBe("expired");

    try {
      await client.request({
        method: "POST",
        path: "/admin/auth/sessions",
        body: { idToken: "tok" },
      });
    } catch (err) {
      expect(err).toBeInstanceOf(SafeApiError);
      expect((err as SafeApiError).retryAfter).toBe(102);
    }
  });
});
