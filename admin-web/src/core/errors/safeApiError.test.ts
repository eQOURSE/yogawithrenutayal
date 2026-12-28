/**
 * Property & unit tests for safe ApiError output (FR-110, FR-111).
 * Property 4: ApiError output contains no token-like strings.
 */

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import { SafeApiError, ERROR_USER_MESSAGES } from "./ApiError";

describe("SafeApiError (FR-110, FR-111)", () => {
  it("FR-110 Property 4: never exposes raw backend messages or token-like strings", () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 10, maxLength: 60 }),
        fc.string({ minLength: 24, maxLength: 80 }),
        (rawMessage, secretToken) => {
          const safeToken = `Bearer ${secretToken.replace(/\s+/g, "x")}`;
          const err = new SafeApiError({
            code: "UNKNOWN_ERROR",
            status: 500,
            details: {
              authorization: safeToken,
              nested: {
                password: "my-secret-password",
                idToken: "test-id-token",
                email: "staff@example.com",
                phoneNumber: "+919876543210",
              },
              safeField: "keep-me",
            },
            requestId: "not-a-uuid",
          });

          const json = JSON.stringify(err.toSafeJSON());
          expect(err.userMessage).toBe(ERROR_USER_MESSAGES.UNKNOWN_ERROR);
          expect(json).not.toContain(rawMessage);
          expect(json).not.toContain("my-secret-password");
          expect(json).not.toContain("eyJhbGciOiJIUzI1NiJ9");
          expect(json).not.toContain("staff@example.com");
          expect(json).not.toContain("+919876543210");
          expect(err.requestId).toBeUndefined();
        },
      ),
      { numRuns: 100 },
    );
  });

  it("FR-111 keeps valid UUID requestId and maps known ErrorCodes", () => {
    const validUuid = "123e4567-e89b-42d3-a456-426614174000";
    const err = new SafeApiError({
      code: "STAFF_SESSION_INVALID",
      status: 401,
      requestId: validUuid,
    });
    expect(err.requestId).toBe(validUuid);
    expect(err.userMessage).toBe(ERROR_USER_MESSAGES.STAFF_SESSION_INVALID);
  });
});
