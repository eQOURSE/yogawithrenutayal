/**
 * Unit tests for ApiError (FR: safe ApiError output).
 */

import { describe, it, expect } from "vitest";
import { createApiError, isApiError } from "./ApiError";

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
