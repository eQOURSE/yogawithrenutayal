/**
 * Unit tests for runtime AppConfig validation (FR-110).
 */

import { describe, it, expect } from "vitest";
import { loadAppConfig } from "./config";

const VALID_ENV = {
  VITE_API_BASE_URL: "http://localhost:3000",
  VITE_FIREBASE_API_KEY: "test-api-key-value",
  VITE_FIREBASE_AUTH_DOMAIN: "yoga-test.firebaseapp.com",
  VITE_FIREBASE_PROJECT_ID: "yoga-test",
  VITE_FIREBASE_APP_ID: "1:123:web:abc",
};

describe("loadAppConfig (FR-110)", () => {
  it("FR-110 loads a valid development config", () => {
    const result = loadAppConfig(VALID_ENV, "development");
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.config.apiBaseUrl).toBe("http://localhost:3000");
      expect(result.config.firebase.projectId).toBe("yoga-test");
    }
  });

  it("FR-110 returns invalid variable names only and never exposes values", () => {
    const result = loadAppConfig(
      {
        VITE_API_BASE_URL: "http://example.com/secret-token",
        VITE_FIREBASE_API_KEY: "",
        VITE_FIREBASE_AUTH_DOMAIN: "yoga-test.firebaseapp.com",
        VITE_FIREBASE_PROJECT_ID: "",
        VITE_FIREBASE_APP_ID: "",
      },
      "production",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.invalidVariableNames).toContain("VITE_API_BASE_URL");
      expect(result.invalidVariableNames).toContain("VITE_FIREBASE_API_KEY");
      expect(result.invalidVariableNames).toContain("VITE_FIREBASE_PROJECT_ID");
      expect(result.invalidVariableNames).toContain("VITE_FIREBASE_APP_ID");
      expect(JSON.stringify(result)).not.toContain("secret-token");
    }
  });

  it("FR-110 rejects firebaseAuthEmulatorUrl in production mode", () => {
    const result = loadAppConfig(
      {
        ...VALID_ENV,
        VITE_API_BASE_URL: "https://api.yogawithrenutayal.com",
        VITE_FIREBASE_AUTH_EMULATOR_URL: "http://127.0.0.1:9099",
      },
      "production",
    );

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.invalidVariableNames).toContain(
        "VITE_FIREBASE_AUTH_EMULATOR_URL",
      );
    }
  });
});
