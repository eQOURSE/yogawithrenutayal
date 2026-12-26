import { useEffect, type ReactNode } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { guardRoute } from "@/core/access/guards";
import { useSession, type SessionStore } from "@/core/auth/sessionStore";
import type { ModuleRegistryEntry } from "@/features/registry/modules";
import { LoadingSkeleton } from "@/shared/ui/Primitives";
import { ForbiddenPage, NotFoundPage } from "./ErrorPages";

export function ProtectedRoute({
  session,
  moduleEntry,
  requireHome = false,
  children,
}: {
  readonly session: SessionStore;
  readonly moduleEntry: ModuleRegistryEntry | null;
  readonly requireHome?: boolean;
  readonly children: ReactNode;
}) {
  const state = useSession(session);
  const location = useLocation();

  useEffect(() => {
    if (state.status === "unknown") {
      void session.refresh();
    }
  }, [state.status, session]);

  const currentUrl = `${location.pathname}${location.search}${location.hash}`;
  const origin =
    typeof window !== "undefined" ? window.location.origin : "http://localhost";

  if (requireHome) {
    if (state.status === "unknown") {
      return <LoadingSkeleton rows={5} />;
    }
    if (state.status === "signedOut" || state.status === "expired") {
      const target =
        state.status === "expired" ? state.returnTo : currentUrl;
      return (
        <Navigate
          to={`/sign-in?returnTo=${encodeURIComponent(target)}`}
          replace
        />
      );
    }
    return <>{children}</>;
  }

  const decision = guardRoute(state, moduleEntry, currentUrl, origin);
  switch (decision.type) {
    case "loading":
      return <LoadingSkeleton rows={5} />;
    case "redirectToSignIn":
      return (
        <Navigate
          to={`/sign-in?returnTo=${encodeURIComponent(decision.returnTo)}`}
          replace
        />
      );
    case "forbidden":
      return <ForbiddenPage />;
    case "notFound":
      return <NotFoundPage />;
    case "allow":
      return <>{children}</>;
  }
}
