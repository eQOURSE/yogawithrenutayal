/**
 * Unit tests for ApiError (FR: safe ApiError output).
 */

import { describe, it, expect } from "vitest";
import { createApiError, isApiError, sanitizeDetails } from "./ApiError";

describe("createApiError", () => {
  it("creates an error with code, message, and status", () => {
    const err = createApiError("UNAUTHORIZED", "Session expired", 401);
    expect(err.code).toBe("UNAUTHORIZED");
    expect(err.message).toBe("Session expired");
    expect(err.status).toBe(401);
    expect(err.retryAfter).toBeUndefined();
  });

  it("includes retryAfter when provided", () => {
    const err = createApiError("RATE_LIMITED", "Too many requests", 429, 30);
    expect(err.retryAfter).toBe(30);
  });

  it("FR-110 maps unknown codes while retaining only safe structured details", () => {
    const err = createApiError(
      "BACKEND_PRIVATE_CODE",
      "fallback text",
      500,
      undefined,
      "not-a-uuid",
      { safe: "value", email: "staff@example.test", nested: [1, Infinity] },
    );
    expect(err).toMatchObject({
      code: "BACKEND_PRIVATE_CODE",
      message: "fallback text",
      status: 500,
    });
    expect(err.details).toEqual({ safe: "value", nested: [1, undefined] });
    expect(err.requestId).toBeUndefined();
  });

  it("FR-110 sanitizes depth, sensitive strings, long strings and unsupported values", () => {
    expect(sanitizeDetails(null)).toBeUndefined();
    expect(
      sanitizeDetails({ authorization: "Bearer test-token" }),
    ).toBeUndefined();
    expect(sanitizeDetails("staff@example.test")).toBe("[REDACTED]");
    expect(sanitizeDetails("short-safe-value")).toBe("short-safe-value");
    expect(sanitizeDetails("x".repeat(121))).toBe("[REDACTED]");
    expect(sanitizeDetails(Symbol("unsupported"))).toBeUndefined();
    expect(
      sanitizeDetails({ a: { b: { c: { d: { e: "too deep" } } } } }),
    ).toBeUndefined();
    expect(
      sanitizeDetails(Array.from({ length: 12 }, (_, index) => index)),
    ).toEqual(Array.from({ length: 10 }, (_, index) => index));
    expect(sanitizeDetails("Bearer test-id-token")).toBe("[REDACTED]");
    expect(sanitizeDetails("abcdefghijklmnop.qrstuvwxyzabcdef")).toBe(
      "[REDACTED]",
    );
    expect(sanitizeDetails("+910000000001")).toBe("[REDACTED]");
  });
});

describe("isApiError", () => {
  it("returns true for ApiError objects", () => {
    expect(isApiError(createApiError("X", "Y", 400))).toBe(true);
  });

  it("returns false for non-objects", () => {
    expect(isApiError(null)).toBe(false);
    expect(isApiError("string")).toBe(false);
    expect(isApiError(42)).toBe(false);
  });

  it("returns false for objects missing required fields", () => {
    expect(isApiError({ code: "X" })).toBe(false);
    expect(isApiError({ message: "Y" })).toBe(false);
    expect(isApiError({ status: 400 })).toBe(false);
  });
});
