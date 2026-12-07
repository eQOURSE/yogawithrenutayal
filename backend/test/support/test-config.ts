import type { AppConfig } from '../../src/core/config/config.schema';

/** Deterministic config for tests. No real secrets; never points at shared infrastructure. */
export function testConfig(overrides: Partial<AppConfig> = {}): AppConfig {
  return {
    APP_ENV: 'test',
    PORT: 0,
    LOG_LEVEL: 'info',
    MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
    MONGODB_DB: 'yoga_test',
    ADMIN_ORIGINS: ['https://admin.test.example'],
    TRUST_PROXY_HOPS: 0,
    MONGODB_SERVER_SELECTION_TIMEOUT_MS: 2000,
    ...overrides,
  };
}
