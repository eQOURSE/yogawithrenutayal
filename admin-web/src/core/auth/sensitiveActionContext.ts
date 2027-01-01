import { createContext, useContext } from "react";
import type { SafeApiError } from "@/core/errors/ApiError";

export type SensitiveActionResult<T> =
  | { readonly status: "success"; readonly data: T }
  | { readonly status: "cancelled" }
  | { readonly status: "error"; readonly error: SafeApiError };

export interface SensitiveActionRunner {
  run<T>(
    action: (reauthToken: string) => Promise<T>,
  ): Promise<SensitiveActionResult<T>>;
  readonly isPending: boolean;
  readonly error: SafeApiError | null;
}

export const SensitiveActionContext =
  createContext<SensitiveActionRunner | null>(null);

export function useSensitiveAction(): SensitiveActionRunner {
  const ctx = useContext(SensitiveActionContext);
  if (!ctx) {
    throw new Error(
      "useSensitiveAction must be used inside SensitiveActionProvider",
    );
  }
  return ctx;
}
