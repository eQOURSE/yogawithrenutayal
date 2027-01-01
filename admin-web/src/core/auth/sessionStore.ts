import { useSyncExternalStore } from "react";
import {
  filterKnownPermissions,
  type PermissionKey,
} from "@/core/access/permissions";

export interface StaffIdentity {
  readonly id: string;
  readonly displayName: string;
  readonly isSuperAdmin: boolean;
  readonly isOwner: boolean;
}

export interface SessionTimes {
  readonly idleExpiresAt: string;
  readonly absoluteExpiresAt: string;
}

export interface MePayload {
  readonly staff: StaffIdentity;
  readonly csrfToken: string;
  readonly permissions: readonly string[];
  readonly session: SessionTimes;
}

export interface SignInExchangePayload {
  readonly staff: StaffIdentity;
  readonly csrfToken: string;
  readonly expiresAt: string;
}

export type SessionState =
  | { readonly status: "unknown" }
  | { readonly status: "signedOut" }
  | {
      readonly status: "signedIn";
      readonly staff: StaffIdentity;
      readonly csrfToken: string;
      readonly permissions: readonly PermissionKey[];
      readonly session: SessionTimes;
      readonly expiresAt?: string;
    }
  | { readonly status: "expired"; readonly returnTo: string };

export interface SessionStore {
  getSnapshot(): SessionState;
  subscribe(listener: () => void): () => void;
  refresh(): Promise<void>;
  acceptSessionExchange(response: SignInExchangePayload): Promise<void>;
  clear(reason: "signedOut" | "expired", returnTo?: string): void;
}

export function createSessionStore(
  fetchMe: () => Promise<MePayload | null>,
): SessionStore {
  let state: SessionState = { status: "unknown" };
  const listeners = new Set<() => void>();

  function emit(next: SessionState) {
    state = next;
    for (const listener of listeners) {
      listener();
    }
  }

  async function refresh(): Promise<void> {
    try {
      const me = await fetchMe();
      if (!me) {
        emit({ status: "signedOut" });
        return;
      }
      emit({
        status: "signedIn",
        staff: me.staff,
        csrfToken: me.csrfToken,
        permissions: filterKnownPermissions(me.permissions),
        session: me.session,
      });
    } catch {
      emit({ status: "signedOut" });
    }
  }

  async function acceptSessionExchange(
    response: SignInExchangePayload,
  ): Promise<void> {
    emit({
      status: "signedIn",
      staff: response.staff,
      csrfToken: response.csrfToken,
      permissions: [],
      session: {
        idleExpiresAt: response.expiresAt,
        absoluteExpiresAt: response.expiresAt,
      },
      expiresAt: response.expiresAt,
    });
    await refresh();
  }

  function clear(reason: "signedOut" | "expired", returnTo = "/") {
    if (reason === "expired") {
      emit({ status: "expired", returnTo });
    } else {
      emit({ status: "signedOut" });
    }
  }

  return {
    getSnapshot: () => state,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    refresh,
    acceptSessionExchange,
    clear,
  };
}

export function useSession(store: SessionStore): SessionState {
  return useSyncExternalStore(
    store.subscribe,
    store.getSnapshot,
    store.getSnapshot,
  );
}
