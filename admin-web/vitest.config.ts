import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: "./src/test/setup.ts",
    include: ["src/**/*.{test,spec}.?(c|m)[jt]s?(x)"],
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["src/**/*.{ts,tsx}"],
      exclude: [
        // The browser bootstrap has no business logic or user-facing branches.
        "src/main.tsx",
        // Declaration files cannot execute and therefore cannot contribute coverage.
        "**/*.d.ts",
        // These files contain only type exports or re-exports of covered modules.
        "**/index.ts",
      ],
      thresholds: {
        lines: 80,
        functions: 80,
        branches: 80,
        statements: 80,
        "src/core/auth/**": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        "src/core/network/**": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        "src/core/access/**": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        "src/core/routing/**": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        "src/core/errors/**": {
          lines: 90,
          functions: 90,
          branches: 90,
          statements: 90,
        },
        "src/features/students/**": {
          lines: 80,
          functions: 80,
          branches: 80,
          statements: 80,
        },
        "src/features/media/**": {
          lines: 80,
          functions: 80,
          branches: 80,
          statements: 80,
        },
      },
    },
  },
});
