import { useCallback, useRef, useState, type ReactNode } from "react";
import type { Clock } from "@/core/clock";
import type {
  AuthIdentity,
  FirebaseAuthAdapter,
  SignInMethod,
} from "@/core/auth/firebaseAuth";
import { SafeApiError } from "@/core/errors/ApiError";
import { ConfirmIdentityDialog } from "./ConfirmIdentityDialog";
import {
  SensitiveActionContext,
  type SensitiveActionResult,
} from "./sensitiveActionContext";

const REAUTH_FRESHNESS_SECONDS = 270;

export function SensitiveActionProvider({
  clock,
  auth,
  children,
}: {
  readonly clock: Clock;
  readonly auth: FirebaseAuthAdapter;
  readonly children: ReactNode;
}) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<SafeApiError | null>(null);
  const [dialogState, setDialogState] = useState<{
    readonly open: boolean;
    readonly preferredMethod: SignInMethod | null;
    readonly externalError: string | null;
  }>({
    open: false,
    preferredMethod: null,
    externalError: null,
  });

  const resolverRef = useRef<((identity: AuthIdentity | null) => void) | null>(
    null,
  );

  const promptForIdentity = useCallback(
    (
      preferredMethod: SignInMethod | null,
      externalError: string | null = null,
    ) =>
      new Promise<AuthIdentity | null>((resolve) => {
        resolverRef.current = resolve;
        setDialogState({
          open: true,
          preferredMethod,
          externalError,
        });
      }),
    [],
  );

  const run = useCallback(
    async <T,>(
      action: (reauthToken: string) => Promise<T>,
    ): Promise<SensitiveActionResult<T>> => {
      setIsPending(true);
      setError(null);
      try {
        const expectedUid = auth.currentUid();
        const authTime = await auth.getAuthTime();
        const nowSeconds = Math.floor(clock.now().getTime() / 1000);
        const isFresh =
          expectedUid !== null &&
          authTime !== null &&
          Math.abs(nowSeconds - authTime) < REAUTH_FRESHNESS_SECONDS;

        let token: string;
        if (isFresh) {
          token = await auth.getFreshIdToken(true);
        } else {
          const identity = await promptForIdentity(auth.lastSignInMethod());
          if (!identity) {
            return { status: "cancelled" };
          }
          if (expectedUid !== null && identity.uid !== expectedUid) {
            await promptForIdentity(
              auth.lastSignInMethod(),
              "Confirm with the signed-in account.",
            );
            return { status: "cancelled" };
          }
          token = identity.idToken;
        }

        const executeWithReplayRetry = async (
          reauthToken: string,
        ): Promise<T> => {
          try {
            return await action(reauthToken);
          } catch (err) {
            if (
              err instanceof SafeApiError &&
              err.code === "ID_TOKEN_REPLAYED"
            ) {
              const refreshed = await auth.getFreshIdToken(true);
              return await action(refreshed);
            }
            if (err instanceof SafeApiError && err.code === "REAUTH_REQUIRED") {
              const identity = await promptForIdentity(auth.lastSignInMethod());
              if (!identity) {
                throw err;
              }
              if (expectedUid !== null && identity.uid !== expectedUid) {
                throw new SafeApiError({
                  code: "PERMISSION_DENIED",
                  status: 403,
                });
              }
              return await action(identity.idToken);
            }
            throw err;
          }
        };

        const data = await executeWithReplayRetry(token);
        return { status: "success", data };
      } catch (err) {
        const safeErr =
          err instanceof SafeApiError
            ? err
            : new SafeApiError({ code: "UNKNOWN_ERROR", status: 500 });
        setError(safeErr);
        return { status: "error", error: safeErr };
      } finally {
        setIsPending(false);
      }
    },
    [auth, clock, promptForIdentity],
  );

  return (
    <SensitiveActionContext.Provider value={{ run, isPending, error }}>
      {children}
      <ConfirmIdentityDialog
        open={dialogState.open}
        preferredMethod={dialogState.preferredMethod}
        externalError={dialogState.externalError}
        auth={auth}
        onCancel={() => {
          setDialogState({
            open: false,
            preferredMethod: null,
            externalError: null,
          });
          resolverRef.current?.(null);
          resolverRef.current = null;
        }}
        onVerified={(identity) => {
          const expectedUid = auth.currentUid();
          if (expectedUid !== null && identity.uid !== expectedUid) {
            setDialogState((prev) => ({
              ...prev,
              externalError: "Confirm with the signed-in account.",
            }));
            return;
          }
          setDialogState({
            open: false,
            preferredMethod: null,
            externalError: null,
          });
          resolverRef.current?.(identity);
          resolverRef.current = null;
        }}
      />
    </SensitiveActionContext.Provider>
  );
}
