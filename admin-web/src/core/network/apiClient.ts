/**
 * Typed API client for the admin panel.
 * Always uses credentials: "include", X-Request-Id, and X-CSRF-Token on mutations.
 */

import {
  SafeApiError,
  isKnownErrorCode,
  type ErrorCode,
} from "@/core/errors/ApiError";
import type { SessionStore } from "@/core/auth/sessionStore";

const API_BASE = "/v1";

export type HttpMethod = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

export interface ApiRequest {
  readonly method: HttpMethod;
  readonly path: string;
  readonly query?: Readonly<
    Record<string, string | number | boolean | null | undefined>
  >;
  readonly body?: unknown;
  readonly reauthToken?: string;
  readonly signal?: AbortSignal;
}

function generateRequestId(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return "00000000-0000-4000-8000-000000000000";
}

function buildUrl(
  path: string,
  query?: Readonly<
    Record<string, string | number | boolean | null | undefined>
  >,
): string {
  const normalized = path.startsWith("/") ? path : `/${path}`;
  if (!query) {
    return `${API_BASE}${normalized}`;
  }
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null && value !== "") {
      params.set(key, String(value));
    }
  }
  const qs = params.toString();
  return qs ? `${API_BASE}${normalized}?${qs}` : `${API_BASE}${normalized}`;
}

function parseRetryAfter(value: string | null): number | undefined {
  if (!value) return undefined;
  const parsed = Number.parseInt(value.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : undefined;
}

export class ApiClient {
  private readonly session: SessionStore;
  private readonly transport: typeof fetch;
  private readonly onCsrfInvalid?: () => void;

  constructor(
    session: SessionStore,
    transport: typeof fetch = (...args) => fetch(...args),
    onCsrfInvalid?: () => void,
  ) {
    this.session = session;
    this.transport = transport;
    this.onCsrfInvalid = onCsrfInvalid;
  }

  async request<TResponse>(req: ApiRequest): Promise<TResponse> {
    const requestId = generateRequestId();
    const isMutation = req.method !== "GET";
    const snapshot = this.session.getSnapshot();

    const headers: Record<string, string> = {
      "X-Request-Id": requestId,
    };

    if (req.body !== undefined) {
      headers["Content-Type"] = "application/json";
    }

    if (isMutation && snapshot.status === "signedIn" && snapshot.csrfToken) {
      headers["X-CSRF-Token"] = snapshot.csrfToken;
    }

    if (req.reauthToken) {
      headers["X-Reauth-Token"] = req.reauthToken;
    }

    let response: Response;
    try {
      response = await this.transport(buildUrl(req.path, req.query), {
        method: req.method,
        credentials: "include",
        headers,
        body: req.body !== undefined ? JSON.stringify(req.body) : undefined,
        signal: req.signal,
      });
    } catch {
      throw new SafeApiError({
        code: "NETWORK_ERROR",
        status: 0,
        requestId,
      });
    }

    if (!response.ok) {
      const retryAfter = parseRetryAfter(response.headers.get("Retry-After"));
      const rawBody = (await response.json().catch(() => null)) as {
        error?: { code?: string; details?: unknown };
        code?: string;
      } | null;

      const rawCode = rawBody?.error?.code ?? rawBody?.code ?? "UNKNOWN_ERROR";
      const code: ErrorCode = isKnownErrorCode(rawCode)
        ? rawCode
        : "UNKNOWN_ERROR";

      if (code === "STAFF_SESSION_INVALID") {
        const returnTo =
          typeof window !== "undefined"
            ? `${window.location.pathname}${window.location.search}${window.location.hash}`
            : "/";
        this.session.clear("expired", returnTo);
      } else if (code === "CSRF_INVALID") {
        await this.session.refresh();
        this.onCsrfInvalid?.();
      }

      throw new SafeApiError({
        code,
        status: response.status,
        details: rawBody?.error?.details,
        requestId: response.headers.get("X-Request-Id") ?? requestId,
        retryAfter,
      });
    }

    if (response.status === 204) {
      return undefined as TResponse;
    }

    return (await response.json()) as TResponse;
  }
}
