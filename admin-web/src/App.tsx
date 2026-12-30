import { useEffect, useMemo, useState } from "react";
import { BrowserRouter, Route, Routes, useNavigate } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { SystemClock, type Clock } from "@/core/clock";
import { loadAppConfig, type ConfigResult } from "@/core/config";
import { ConfigErrorPage } from "@/core/config/ConfigErrorPage";
import {
  createSessionStore,
  useSession,
  type MePayload,
  type SessionStore,
} from "@/core/auth/sessionStore";
import {
  createFirebaseAuthAdapter,
  type FirebaseAuthAdapter,
} from "@/core/auth/firebaseAuth";
import { SensitiveActionProvider } from "@/core/auth/useSensitiveAction";
import { ApiClient } from "@/core/network/apiClient";
import { NotFoundPage, ProtectedRoute } from "@/core/routing";
import { MODULES } from "@/features/registry/modules";
import { SignInPage } from "@/features/auth/SignInPage";
import { StatusPage } from "@/features/status/StatusPage";
import { Dashboard } from "@/features/dashboard/Dashboard";
import { RolesPage } from "@/features/roles/RolesPage";
import { StaffListPage } from "@/features/staff/StaffListPage";
import { StaffDetailPage } from "@/features/staff/StaffDetailPage";
import { AuditPage } from "@/features/audit/AuditPage";
import { FaqCategoriesPage } from "@/features/content/FaqCategoriesPage";
import { FaqsPage } from "@/features/content/FaqsPage";
import { PoliciesPage } from "@/features/content/PoliciesPage";
import { StudentsListPage, StudentDetailPage } from "@/features/students";
import {
  MediaDetailPage,
  MediaEditorPage,
  MediaVideosPage,
  TaxonomyPage,
} from "@/features/media/MediaPages";
import { AppShell } from "@/shared/components/AppShell";
import { ToastProvider } from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";

function moduleByKey(key: string) {
  return MODULES.find((m) => m.key === key) ?? null;
}

function AuthenticatedShell({
  session,
  api,
  auth,
  clock,
  queryClient,
  children,
}: {
  readonly session: SessionStore;
  readonly api: ApiClient;
  readonly auth: FirebaseAuthAdapter;
  readonly clock: Clock;
  readonly queryClient: QueryClient;
  readonly children: React.ReactNode;
}) {
  const navigate = useNavigate();
  const state = useSession(session);
  const [signingOut, setSigningOut] = useState(false);
  const [isOnline, setIsOnline] = useState(
    typeof navigator !== "undefined" ? navigator.onLine : true,
  );

  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      await api.request({
        method: "DELETE",
        path: "/admin/auth/sessions/current",
      });
    } catch {
      // Clear local state regardless of network failure
    } finally {
      session.clear("signedOut");
      queryClient.clear();
      await auth.signOut().catch(() => undefined);
      setSigningOut(false);
      navigate("/sign-in", { replace: true });
    }
  }

  return (
    <AppShell
      session={state}
      clock={clock}
      isOnline={isOnline}
      onSignOut={() => void handleSignOut()}
      signingOut={signingOut}
    >
      {children}
    </AppShell>
  );
}

export function AppShellRouter({
  configResult,
  clock,
  session,
  api,
  auth,
  onRetryConfig,
}: {
  readonly configResult: ConfigResult;
  readonly clock: Clock;
  readonly session: SessionStore;
  readonly api: ApiClient;
  readonly auth: FirebaseAuthAdapter;
  readonly onRetryConfig: () => void;
}) {
  const queryClient = useMemo(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: { retry: 1, refetchOnWindowFocus: false },
          mutations: { retry: 0 },
        },
      }),
    [],
  );

  const sessionState = useSession(session);

  if (!configResult.ok) {
    return (
      <Routes>
        <Route
          path="/status"
          element={<StatusPage api={api} clock={clock} />}
        />
        <Route
          path="*"
          element={
            <ConfigErrorPage
              invalidVariableNames={configResult.invalidVariableNames}
              onRetry={onRetryConfig}
            />
          }
        />
      </Routes>
    );
  }

  const currentStaffId =
    sessionState.status === "signedIn" ? sessionState.staff.id : "";

  const wrapProtected = (
    moduleKey: string | null,
    element: React.ReactNode,
    requireHome = false,
  ) => (
    <ProtectedRoute
      session={session}
      moduleEntry={moduleKey ? moduleByKey(moduleKey) : null}
      requireHome={requireHome}
    >
      <AuthenticatedShell
        session={session}
        api={api}
        auth={auth}
        clock={clock}
        queryClient={queryClient}
      >
        {element}
      </AuthenticatedShell>
    </ProtectedRoute>
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <SensitiveActionProvider clock={clock} auth={auth}>
          <Routes>
            <Route
              path="/sign-in"
              element={
                <SignInPage
                  auth={auth}
                  api={api}
                  session={session}
                  clock={clock}
                />
              }
            />
            <Route
              path="/status"
              element={<StatusPage api={api} clock={clock} />}
            />

            <Route
              path="/"
              element={wrapProtected(
                null,
                <Dashboard
                  session={sessionState}
                  onSignOut={() => {
                    void api
                      .request({
                        method: "DELETE",
                        path: "/admin/auth/sessions/current",
                      })
                      .catch(() => undefined)
                      .finally(() => {
                        session.clear("signedOut");
                        queryClient.clear();
                        void auth.signOut().catch(() => undefined);
                      });
                  }}
                />,
                true,
              )}
            />

            <Route
              path="/roles"
              element={wrapProtected("roles", <RolesPage api={api} />)}
            />
            <Route
              path="/staff"
              element={wrapProtected("staff", <StaffListPage api={api} />)}
            />
            <Route
              path="/staff/:id"
              element={wrapProtected(
                "staff",
                <StaffDetailPage api={api} currentStaffId={currentStaffId} />,
              )}
            />
            <Route
              path="/audit"
              element={wrapProtected("audit", <AuditPage api={api} />)}
            />
            <Route
              path="/content/faq-categories"
              element={wrapProtected(
                "faq-categories",
                <FaqCategoriesPage api={api} />,
              )}
            />
            <Route
              path="/content/faqs"
              element={wrapProtected("faqs", <FaqsPage api={api} />)}
            />
            <Route
              path="/content/policies"
              element={wrapProtected("policies", <PoliciesPage api={api} />)}
            />
            <Route
              path="/students"
              element={wrapProtected(
                "students",
                <StudentsListPage api={api} />,
              )}
            />
            <Route
              path="/students/:id"
              element={wrapProtected(
                "students",
                <StudentDetailPage api={api} session={session} />,
              )}
            />
            <Route
              path="/media/videos"
              element={wrapProtected(
                "media-videos",
                <MediaVideosPage api={api} />,
              )}
            />
            <Route
              path="/media/videos/new"
              element={wrapProtected(
                "media-videos",
                <MediaEditorPage api={api} />,
              )}
            />
            <Route
              path="/media/videos/:id/edit"
              element={wrapProtected(
                "media-videos",
                <MediaEditorPage api={api} />,
              )}
            />
            <Route
              path="/media/videos/:id"
              element={wrapProtected(
                "media-videos",
                <MediaDetailPage api={api} />,
              )}
            />
            <Route
              path="/media/categories"
              element={wrapProtected(
                "video-categories",
                <TaxonomyPage api={api} kind="category" />,
              )}
            />
            <Route
              path="/media/difficulty-levels"
              element={wrapProtected(
                "difficulty-levels",
                <TaxonomyPage api={api} kind="difficulty" />,
              )}
            />

            <Route path="*" element={wrapProtected(null, <NotFoundPage />)} />
          </Routes>
        </SensitiveActionProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

function AppWithToastBridge({
  configResult,
  clock,
  onRetryConfig,
}: {
  readonly configResult: ConfigResult;
  readonly clock: Clock;
  readonly onRetryConfig: () => void;
}) {
  const { pushToast } = useToast();

  const { session, api, auth } = useMemo(() => {
    let clientRef: ApiClient | null = null;
    const store = createSessionStore(async () => {
      if (!clientRef) return null;
      return clientRef.request<MePayload>({
        method: "GET",
        path: "/admin/me",
      });
    });
    const client = new ApiClient(store, undefined, () => {
      pushToast("Your session changed. Repeat the action.", "error");
    });
    clientRef = client;

    const adapter: FirebaseAuthAdapter = configResult.ok
      ? createFirebaseAuthAdapter(configResult.config)
      : {
          signInWithEmail: async () => {
            throw new Error("UNCONFIGURED");
          },
          startPhoneSignIn: async () => {
            throw new Error("UNCONFIGURED");
          },
          confirmCode: async () => {
            throw new Error("UNCONFIGURED");
          },
          sendPasswordReset: async () => undefined,
          getFreshIdToken: async () => {
            throw new Error("UNCONFIGURED");
          },
          getAuthTime: async () => null,
          currentUid: () => null,
          lastSignInMethod: () => null,
          reauthenticate: async () => {
            throw new Error("UNCONFIGURED");
          },
          signOut: async () => undefined,
        };

    return { session: store, api: client, auth: adapter };
  }, [configResult, pushToast]);

  return (
    <AppShellRouter
      configResult={configResult}
      clock={clock}
      session={session}
      api={api}
      auth={auth}
      onRetryConfig={onRetryConfig}
    />
  );
}

function App() {
  const [configVersion, setConfigVersion] = useState(0);
  const clock = useMemo(() => new SystemClock(), []);

  const configResult = useMemo(() => {
    void configVersion;
    const mode =
      import.meta.env.MODE === "production"
        ? "production"
        : import.meta.env.MODE === "test"
          ? "test"
          : "development";
    return loadAppConfig(
      import.meta.env as Record<string, string | undefined>,
      mode,
    );
  }, [configVersion]);

  return (
    <BrowserRouter>
      <ToastProvider>
        <AppWithToastBridge
          configResult={configResult}
          clock={clock}
          onRetryConfig={() => setConfigVersion((v) => v + 1)}
        />
      </ToastProvider>
    </BrowserRouter>
  );
}

export default App;
