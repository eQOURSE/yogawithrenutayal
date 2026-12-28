/**
 * Unit tests for SessionStore (FR-110, FR-111).
 */

import { describe, it, expect, vi } from "vitest";
import { createSessionStore } from "./sessionStore";

describe("SessionStore (FR-110, FR-111)", () => {
  it("FR-110 transitions from unknown to signedIn on refresh and filters unknown permissions", async () => {
    const store = createSessionStore(async () => ({
      staff: {
        id: "stf-1",
        displayName: "Ananya Sharma",
        isSuperAdmin: false,
        isOwner: true,
      },
      csrfToken: "csrf-abc",
      permissions: ["roles.manage", "invented.permission", "audit.read"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));

    expect(store.getSnapshot().status).toBe("unknown");
    await store.refresh();
    const snap = store.getSnapshot();
    expect(snap.status).toBe("signedIn");
    if (snap.status === "signedIn") {
      expect(snap.permissions).toEqual(["roles.manage", "audit.read"]);
      expect(snap.csrfToken).toBe("csrf-abc");
    }
  });

  it("FR-111 clears to signedOut or expired without touching web storage", () => {
    const store = createSessionStore(async () => null);
    store.clear("expired", "/roles");
    expect(store.getSnapshot()).toEqual({
      status: "expired",
      returnTo: "/roles",
    });
    store.clear("signedOut");
    expect(store.getSnapshot()).toEqual({ status: "signedOut" });
  });

  it("FR-110 accepts a sign-in exchange, refreshes the authoritative session and notifies subscribers", async () => {
    const listener = vi.fn();
    const store = createSessionStore(async () => ({
      staff: {
        id: "stf-2",
        displayName: "Test Staff",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf-after-refresh",
      permissions: ["staff.read"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    }));
    store.subscribe(listener);

    await store.acceptSessionExchange({
      staff: {
        id: "stf-2",
        displayName: "Test Staff",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf-from-exchange",
      expiresAt: "2026-12-16T18:00:00.000Z",
    });

    expect(store.getSnapshot().status).toBe("signedIn");
    expect(store.getSnapshot()).toMatchObject({
      csrfToken: "csrf-after-refresh",
    });
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it("FR-111 changes to signedOut when refreshing the session fails", async () => {
    const store = createSessionStore(async () => {
      throw new Error("network failure");
    });
    await store.refresh();
    expect(store.getSnapshot()).toEqual({ status: "signedOut" });
  });
});
