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

  it("FR-110 returns undefined for 204 responses and serializes query values safely", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    const store = createSessionStore(async () => null);
    const client = new ApiClient(store, fetchSpy);

    await expect(
      client.request({
        method: "GET",
        path: "admin/roles",
        query: { page: 2, active: false, omitted: null, empty: "" },
      }),
    ).resolves.toBeUndefined();
    expect(fetchSpy).toHaveBeenCalledWith(
      "/v1/admin/roles?page=2&active=false",
      expect.objectContaining({ method: "GET" }),
    );
  });

  it("FR-111 maps transport failures and unknown server codes to safe errors", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("private network detail"));
    const client = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    await expect(
      client.request({ method: "GET", path: "/admin/me" }),
    ).rejects.toMatchObject({
      code: "NETWORK_ERROR",
      status: 0,
    });

    fetchSpy.mockResolvedValue(
      new Response(JSON.stringify({ code: "SERVER_PRIVATE_CODE" }), {
        status: 500,
      }),
    );
    await expect(
      client.request({ method: "GET", path: "/admin/me" }),
    ).rejects.toMatchObject({
      code: "UNKNOWN_ERROR",
      status: 500,
    });
  });

  it("FR-111 refreshes the session and invokes the CSRF callback after CSRF_INVALID", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "CSRF_INVALID" } }), {
        status: 403,
        headers: { "X-Request-Id": "123e4567-e89b-42d3-a456-426614174000" },
      }),
    );
    const refresh = vi.fn().mockResolvedValue(undefined);
    const store = createSessionStore(async () => null);
    const session = { ...store, refresh };
    const onCsrfInvalid = vi.fn();
    const client = new ApiClient(session, fetchSpy, onCsrfInvalid);

    await expect(
      client.request({ method: "POST", path: "/admin/roles", body: {} }),
    ).rejects.toMatchObject({
      code: "CSRF_INVALID",
    });
    expect(refresh).toHaveBeenCalledOnce();
    expect(onCsrfInvalid).toHaveBeenCalledOnce();
  });

  it("FR-111 ignores invalid Retry-After values and preserves a valid response request id", async () => {
    const fetchSpy = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify({ error: { code: "RATE_LIMITED" } }), {
        status: 429,
        headers: {
          "Retry-After": "not-a-number",
          "X-Request-Id": "123e4567-e89b-42d3-a456-426614174000",
        },
      }),
    );
    const client = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    await expect(
      client.request({ method: "GET", path: "/admin/roles" }),
    ).rejects.toMatchObject({
      code: "RATE_LIMITED",
      retryAfter: undefined,
      requestId: "123e4567-e89b-42d3-a456-426614174000",
    });
  });

  it("FR-110 uses a deterministic UUID shape when crypto.randomUUID is unavailable", async () => {
    vi.stubGlobal("crypto", {});
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    const client = new ApiClient(
      createSessionStore(async () => null),
      fetchSpy,
    );
    await client.request({ method: "GET", path: "/admin/me" });
    expect(
      (fetchSpy.mock.calls[0]?.[1]?.headers as Record<string, string>)[
        "X-Request-Id"
      ],
    ).toBe("00000000-0000-4000-8000-000000000000");
    vi.unstubAllGlobals();
  });

  it("FR-110 uses the default fetch transport when no transport is supplied", async () => {
    const fetchSpy = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetchSpy);
    const client = new ApiClient(createSessionStore(async () => null));
    await client.request({ method: "GET", path: "/admin/me" });
    expect(fetchSpy).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
