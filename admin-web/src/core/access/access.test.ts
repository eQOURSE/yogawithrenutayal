/**
 * Property & unit tests for ModuleRegistry, returnTo, and route guards (FR-109, FR-110, FR-114, FR-116).
 * Property 2: returnTo is never cross-origin.
 * Property 3: Registry visibility implies availability and authorization.
 */

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { resolveReturnTo } from "./returnTo";
import {
  isModuleAvailable,
  meetsRequirement,
  visibleModules,
  guardRoute,
} from "./guards";
import { filterKnownPermissions, isPermissionKey } from "./permissions";
import { MODULES } from "@/features/registry/modules";
import type { SessionState } from "@/core/auth/sessionStore";

const APP_ORIGIN = "https://admin.yogawithrenutayal.com";

describe("resolveReturnTo (FR-110, Property 2)", () => {
  it("FR-110 Property 2: never resolves to a cross-origin or protocol-relative URL", () => {
    fc.assert(
      fc.property(fc.string(), (candidate) => {
        const result = resolveReturnTo(candidate, APP_ORIGIN);
        expect(result.startsWith("/")).toBe(true);
        expect(result.startsWith("//")).toBe(false);
        const resolved = new URL(result, APP_ORIGIN);
        expect(resolved.origin).toBe(APP_ORIGIN);
      }),
      { numRuns: 100 },
    );
  });

  it("FR-110 preserves valid local paths with query and hash", () => {
    expect(resolveReturnTo("/audit?action=role.updated#top", APP_ORIGIN)).toBe(
      "/audit?action=role.updated#top",
    );
    expect(
      resolveReturnTo(`${APP_ORIGIN}/staff/123?tab=roles`, APP_ORIGIN),
    ).toBe("/staff/123?tab=roles");
  });

  it("FR-110 rejects evil URLs and falls back to /", () => {
    expect(resolveReturnTo(null, APP_ORIGIN)).toBe("/");
    expect(resolveReturnTo(undefined, APP_ORIGIN)).toBe("/");
    expect(resolveReturnTo(" /audit ", APP_ORIGIN)).toBe("/audit");
    expect(resolveReturnTo("/audit\\x", APP_ORIGIN)).toBe("/");
    expect(resolveReturnTo("/audit", "ftp://admin.example")).toBe("/");
    expect(resolveReturnTo("https://evil.example/phish", APP_ORIGIN)).toBe("/");
    expect(resolveReturnTo("//evil.example/phish", APP_ORIGIN)).toBe("/");
    expect(resolveReturnTo("javascript:alert(1)", APP_ORIGIN)).toBe("/");
    expect(
      resolveReturnTo(
        "https://user:pass@admin.yogawithrenutayal.com/x",
        APP_ORIGIN,
      ),
    ).toBe("/");
  });
});

describe("ModuleRegistry & guards (FR-109, FR-114, FR-116, Property 3)", () => {
  it("FR-109 accepts only known permission keys and owner-only requirements", () => {
    expect(isPermissionKey("roles.manage")).toBe(true);
    expect(isPermissionKey("not-a-permission")).toBe(false);
    expect(
      filterKnownPermissions(["roles.manage", "not-a-permission"]),
    ).toEqual(["roles.manage"]);
    expect(
      meetsRequirement(
        {
          id: "owner",
          displayName: "Owner",
          isSuperAdmin: true,
          isOwner: true,
        },
        [],
        { owner: true },
      ),
    ).toBe(true);
    expect(
      meetsRequirement(
        {
          id: "staff",
          displayName: "Staff",
          isSuperAdmin: false,
          isOwner: false,
        },
        [],
        { owner: true },
      ),
    ).toBe(false);
  });

  it("FR-109 Property 3: visibleModules only returns available and permitted entries", () => {
    const signedIn: SessionState = {
      status: "signedIn",
      staff: {
        id: "stf-1",
        displayName: "Kavita",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf-1",
      permissions: ["roles.manage", "content.manage"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    };

    const visible = visibleModules(signedIn);
    for (const entry of visible) {
      expect(entry.available).toBe(true);
      expect(
        meetsRequirement(signedIn.staff, signedIn.permissions, entry.requires),
      ).toBe(true);
    }

    const keys = visible.map((m) => m.key);
    expect(keys).toContain("roles");
    expect(keys).toContain("faqs");
    expect(keys).not.toContain("staff");
    expect(keys).not.toContain("students");
    expect(keys).not.toContain("billing-plans");
  });

  it("FR-116 guardRoute returns loading, redirectToSignIn, forbidden, or notFound properly", () => {
    const rolesEntry = MODULES.find((m) => m.key === "roles")!;
    const studentsEntry = MODULES.find((m) => m.key === "students")!;

    expect(
      guardRoute({ status: "unknown" }, rolesEntry, "/roles", APP_ORIGIN),
    ).toEqual({ type: "loading" });

    expect(
      guardRoute({ status: "signedOut" }, rolesEntry, "/roles", APP_ORIGIN),
    ).toEqual({ type: "redirectToSignIn", returnTo: "/roles" });

    const limitedSession: SessionState = {
      status: "signedIn",
      staff: {
        id: "stf-2",
        displayName: "Meera",
        isSuperAdmin: false,
        isOwner: false,
      },
      csrfToken: "csrf",
      permissions: ["audit.read"],
      session: {
        idleExpiresAt: "2026-12-16T18:00:00.000Z",
        absoluteExpiresAt: "2026-12-17T00:00:00.000Z",
      },
    };

    expect(
      guardRoute(limitedSession, rolesEntry, "/roles", APP_ORIGIN),
    ).toEqual({ type: "forbidden" });

    expect(
      guardRoute(limitedSession, studentsEntry, "/students", APP_ORIGIN),
    ).toEqual({ type: "forbidden" });

    expect(isModuleAvailable(rolesEntry)).toBe(true);
    expect(guardRoute(limitedSession, null, "/roles", APP_ORIGIN)).toEqual({
      type: "notFound",
    });
    expect(
      guardRoute(
        { status: "expired", returnTo: "/roles" },
        rolesEntry,
        "/roles",
        APP_ORIGIN,
      ),
    ).toEqual({ type: "redirectToSignIn", returnTo: "/roles" });
    expect(
      guardRoute(
        {
          ...limitedSession,
          permissions: ["roles.manage"],
        },
        rolesEntry,
        "/roles",
        APP_ORIGIN,
      ),
    ).toEqual({ type: "allow" });
  });
});
