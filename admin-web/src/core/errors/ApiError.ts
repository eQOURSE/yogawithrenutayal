/**
 * ApiError — safe error representation for API failures.
 * Never exposes raw server internals, headers, or token-like strings.
 */

export type ErrorCode =
  | "STAFF_ACCESS_DENIED"
  | "STAFF_EMAIL_NOT_VERIFIED"
  | "STAFF_SIGN_IN_METHOD_NOT_ALLOWED"
  | "REAUTH_REQUIRED"
  | "ID_TOKEN_REPLAYED"
  | "IDENTITY_UNAVAILABLE"
  | "RATE_LIMITED"
  | "STAFF_SESSION_INVALID"
  | "CSRF_INVALID"
  | "PERMISSION_DENIED"
  | "ROLE_NAME_TAKEN"
  | "ROLE_ARCHIVED"
  | "STAFF_PROTECTED"
  | "STAFF_ALREADY_EXISTS"
  | "ROLE_NOT_FOUND"
  | "CATEGORY_NAME_TAKEN"
  | "CATEGORY_NOT_FOUND"
  | "DIFFICULTY_NAME_TAKEN"
  | "DIFFICULTY_NOT_FOUND"
  | "MEDIA_DELETED"
  | "MEDIA_IN_USE"
  | "MEDIA_IN_FALLBACK_LIST"
  | "NOT_FOUND"
  | "VALIDATION_FAILED"
  | "INVALID_STATE"
  | "POLICY_DRAFT_EXISTS"
  | "NETWORK_ERROR"
  | "UNKNOWN_ERROR";

export const ERROR_USER_MESSAGES = {
  STAFF_ACCESS_DENIED: "This account cannot access the admin panel.",
  STAFF_EMAIL_NOT_VERIFIED: "Verify your email address, then sign in again.",
  STAFF_SIGN_IN_METHOD_NOT_ALLOWED:
    "Use phone OTP or email and password to sign in.",
  REAUTH_REQUIRED: "Confirm it's you to continue.",
  ID_TOKEN_REPLAYED: "Your confirmation could not be reused. Try again.",
  IDENTITY_UNAVAILABLE: "Sign-in service unavailable. Try again shortly.",
  RATE_LIMITED: "Too many attempts. Try again later.",
  STAFF_SESSION_INVALID: "Your session has ended. Sign in again.",
  CSRF_INVALID: "Your session changed. Repeat the action.",
  PERMISSION_DENIED: "You do not have access to this action.",
  ROLE_NAME_TAKEN: "A role with this name already exists.",
  ROLE_ARCHIVED: "This role is archived.",
  STAFF_PROTECTED: "This staff account is protected.",
  STAFF_ALREADY_EXISTS: "A staff account already exists for this person.",
  ROLE_NOT_FOUND: "The selected role no longer exists.",
  CATEGORY_NAME_TAKEN: "A category with this name already exists.",
  CATEGORY_NOT_FOUND: "The selected category no longer exists.",
  DIFFICULTY_NAME_TAKEN: "A difficulty level with this name already exists.",
  DIFFICULTY_NOT_FOUND: "The selected difficulty level is no longer available.",
  MEDIA_DELETED: "This video was deleted and can't be edited.",
  MEDIA_IN_USE: "This video is used by upcoming premieres.",
  MEDIA_IN_FALLBACK_LIST: "Remove it from the premiere fallback list first.",
  NOT_FOUND: "This record no longer exists.",
  VALIDATION_FAILED: "Some details aren't valid. Check the form and try again.",
  INVALID_STATE: "This record changed. The latest version has been loaded.",
  POLICY_DRAFT_EXISTS: "A draft already exists.",
  NETWORK_ERROR:
    "The service cannot be reached. Check your connection and try again.",
  UNKNOWN_ERROR: "Something went wrong. Try again.",
} as const satisfies Record<ErrorCode, string>;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const SENSITIVE_KEYS = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "token",
  "idtoken",
  "reauthtoken",
  "csrftoken",
  "password",
  "otp",
  "code",
  "secret",
  "email",
  "phonenumber",
  "phone",
]);

function looksSensitiveString(value: string): boolean {
  if (/^bearer\s+/i.test(value)) return true;
  if (/^[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/.test(value)) return true;
  if (/@/.test(value)) return true;
  if (/^\d{4}-\d{2}-\d{2}(?:T[^\s]+)?$/.test(value)) return false;
  if (/^\+?[1-9]\d{7,14}$/.test(value.replace(/[\s-]/g, ""))) return true;
  if (value.length > 120) return true;
  return false;
}

export function sanitizeDetails(value: unknown, depth = 0): unknown {
  if (depth > 3 || value === null || value === undefined) {
    return undefined;
  }
  if (typeof value === "boolean" || typeof value === "number") {
    return Number.isFinite(value) ? value : undefined;
  }
  if (typeof value === "string") {
    return looksSensitiveString(value) ? "[REDACTED]" : value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 10).map((item) => sanitizeDetails(item, depth + 1));
  }
  if (typeof value === "object") {
    const out: Record<string, unknown> = {};
    const entries = Object.entries(value as Record<string, unknown>).slice(
      0,
      15,
    );
    for (const [k, v] of entries) {
      if (SENSITIVE_KEYS.has(k.toLowerCase())) {
        continue;
      }
      const sanitized = sanitizeDetails(v, depth + 1);
      if (sanitized !== undefined) {
        out[k] = sanitized;
      }
    }
    return Object.keys(out).length > 0 ? out : undefined;
  }
  return undefined;
}

export function isKnownErrorCode(code: string): code is ErrorCode {
  return code in ERROR_USER_MESSAGES;
}

export class SafeApiError extends Error {
  readonly code: ErrorCode;
  readonly status: number;
  readonly details: unknown;
  readonly requestId?: string;
  readonly retryAfter?: number;

  constructor(input: {
    code: ErrorCode;
    status: number;
    details?: unknown;
    requestId?: string;
    retryAfter?: number;
  }) {
    super(ERROR_USER_MESSAGES[input.code]);
    this.name = "SafeApiError";
    this.code = input.code;
    this.status = input.status;
    this.details = sanitizeDetails(input.details);
    this.requestId =
      input.requestId && UUID_PATTERN.test(input.requestId)
        ? input.requestId
        : undefined;
    this.retryAfter = input.retryAfter;
  }

  get userMessage(): string {
    return ERROR_USER_MESSAGES[this.code];
  }

  toSafeJSON() {
    return {
      code: this.code,
      status: this.status,
      ...(this.requestId ? { requestId: this.requestId } : {}),
      userMessage: this.userMessage,
      ...(this.details !== undefined ? { details: this.details } : {}),
    };
  }
}

export interface ApiError {
  readonly code: string;
  readonly message: string;
  readonly status: number;
  readonly retryAfter?: number;
  readonly requestId?: string;
  readonly details?: unknown;
}

export function createApiError(
  code: string,
  message: string,
  status: number,
  retryAfter?: number,
  requestId?: string,
  details?: unknown,
): ApiError {
  const safeCode: ErrorCode = isKnownErrorCode(code) ? code : "UNKNOWN_ERROR";
  const safeErr = new SafeApiError({
    code: safeCode,
    status,
    details,
    requestId,
    retryAfter,
  });
  return {
    code,
    message: isKnownErrorCode(code) ? safeErr.userMessage : message,
    status,
    retryAfter,
    requestId: safeErr.requestId,
    details: safeErr.details,
  };
}

export function isApiError(value: unknown): value is ApiError {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    "message" in value &&
    "status" in value
  );
}
