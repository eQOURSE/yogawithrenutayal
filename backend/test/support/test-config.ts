import type { AppConfig } from '../../src/core/config/config.schema';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** Deterministic config for tests. No real secrets; never points at shared infrastructure. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    APP_ENV: 'test',
    PORT: 0,
    LOG_LEVEL: 'info',
    MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
    MONGODB_DB: 'yoga_test',
    FIREBASE_PROJECT_ID: 'yoga-test',
    YOUTUBE_API_KEY: undefined,
    FIREBASE_CREDENTIALS_JSON: undefined,
    FIREBASE_AUTH_EMULATOR_HOST: undefined,
    AUTH_FRESHNESS_SECONDS: 300,
    STAFF_CSRF_SECRET: 'test-only-staff-csrf-secret-0123456789012345',
    ADMIN_ORIGINS: ['https://admin.test.example'],
    TRUST_PROXY_HOPS: 0,
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: 2000,
    JOBS_CONCURRENCY: 4,
    JOBS_POLL_INTERVAL_MS: 1000,
    JOBS_LEASE_MS: 60_000,
    JOBS_BACKOFF_BASE_MS: 30_000,
    JOBS_BACKOFF_MAX_MS: 3_600_000,
    JOBS_SHUTDOWN_GRACE_MS: 25_000,
    JOBS_AUTOSTART: false,
    DEV_ENTITLE_ALL_STUDENTS: false,
    STORAGE_DRIVER: 'local',
    LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-test-storage'),
    STORAGE_SIGNING_SECRET: 'test-storage-signing-secret-0123456789012345',
    STORAGE_PUBLIC_BASE_URL: 'http://127.0.0.1:3000',
    ...overrides,
  };
}
