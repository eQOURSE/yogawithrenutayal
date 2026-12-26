/**
 * Environment configuration for the admin panel.
 * Reads Vite env variables exposed under VITE_* prefix.
 */

export const env = {
  apiBaseUrl: import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3000",
  firebaseApiKey: import.meta.env.VITE_FIREBASE_API_KEY ?? "",
  firebaseAuthDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN ?? "",
  firebaseProjectId: import.meta.env.VITE_FIREBASE_PROJECT_ID ?? "",
  isDev: import.meta.env.MODE === "development",
  isTest: import.meta.env.MODE === "test",
} as const;

export type Env = typeof env;
