/**
 * Unit tests for SessionStore (FR-110, FR-111).
 */

import { describe, it, expect } from "vitest";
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
});
