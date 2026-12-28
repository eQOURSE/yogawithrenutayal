import type { PermissionKey } from "@/core/access/permissions";
import { resolveReturnTo } from "@/core/access/returnTo";
import type { SessionState, StaffIdentity } from "@/core/auth/sessionStore";
import {
  MODULES,
  type ModuleRegistryEntry,
  type ModuleRequirement,
} from "@/features/registry/modules";

export function isModuleAvailable(entry: ModuleRegistryEntry): boolean {
  return entry.available === true;
}

export function meetsRequirement(
  staff: StaffIdentity,
  permissions: readonly PermissionKey[],
  requirement: ModuleRequirement,
): boolean {
  if ("owner" in requirement) {
    return staff.isOwner === true;
  }
  return permissions.includes(requirement.permission);
}

export function visibleModules(
  state: SessionState,
): readonly ModuleRegistryEntry[] {
  if (state.status !== "signedIn") {
    return [];
  }
  return MODULES.filter(
    (entry) =>
      isModuleAvailable(entry) &&
      meetsRequirement(state.staff, state.permissions, entry.requires),
  );
}

export type GuardDecision =
  | { readonly type: "allow" }
  | { readonly type: "loading" }
  | { readonly type: "redirectToSignIn"; readonly returnTo: string }
  | { readonly type: "forbidden" }
  | { readonly type: "notFound" };

export function guardRoute(
  state: SessionState,
  entry: ModuleRegistryEntry | null,
  currentUrl: string,
  appOrigin: string,
): GuardDecision {
  if (state.status === "unknown") {
    return { type: "loading" };
  }
  if (state.status === "signedOut" || state.status === "expired") {
    return {
      type: "redirectToSignIn",
      returnTo: resolveReturnTo(currentUrl, appOrigin),
    };
  }
  if (!entry || !isModuleAvailable(entry)) {
    return { type: "notFound" };
  }
  if (!meetsRequirement(state.staff, state.permissions, entry.requires)) {
    return { type: "forbidden" };
  }
  return { type: "allow" };
}
