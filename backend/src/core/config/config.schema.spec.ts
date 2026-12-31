import { Test } from '@nestjs/testing';
import { generateKeyPairSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ConfigModule } from './config.module';
import { ConfigValidationError, loadConfig } from './config.schema';

const validDev = {
  APP_ENV: 'dev',
  MONGODB_URI: 'mongodb://localhost:27017/?replicaSet=rs0',
  MONGODB_DB: 'yoga_dev',
  FIREBASE_PROJECT_ID: 'yoga-test',
  STAFF_CSRF_SECRET: 'test-only-staff-csrf-secret-0123456789012345',
  STORAGE_DRIVER: 'local',
  LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-config-test-storage'),
  STORAGE_SIGNING_SECRET: 'test-storage-signing-secret-0123456789012345',
};

function testCredentials(projectId = 'yoga-test'): string {
  const { privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 2048,
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
    publicKeyEncoding: { type: 'spki', format: 'pem' },
  });
  return JSON.stringify({
    project_id: projectId,
    client_email: 'firebase@example.test',
    private_key: privateKey,
  });
}

describe('config (foundation)', () => {
  it('parses a minimal dev environment and applies defaults', () => {
    const config = loadConfig(validDev);
    expect(config).toMatchObject({ APP_ENV: 'dev', PORT: 3000, LOG_LEVEL: 'info', TRUST_PROXY_HOPS: 0 });
    expect(config.ADMIN_ORIGINS).toEqual([]);
  });

  it('splits ADMIN_ORIGINS into a list', () => {
    const config = loadConfig({
      ...validDev,
      ADMIN_ORIGINS: 'http://localhost:5173, https://admin.dev.example',
    });
    expect(config.ADMIN_ORIGINS).toEqual(['http://localhost:5173', 'https://admin.dev.example']);
  });

  it('fails fast when a required secret is missing', () => {
    const { MONGODB_URI: _omit, ...env } = validDev;
    expect(() => loadConfig(env)).toThrow(ConfigValidationError);
    expect(() => loadConfig(env)).toThrow(/MONGODB_URI/);
  });

  it('never echoes supplied values in the error', () => {
    const secret = 'mongodb+srv://user:SuperSecretPassword@cluster.example';
    try {
      loadConfig({ ...validDev, MONGODB_URI: secret, PORT: 'not-a-port-secret' });
      throw new Error('expected loadConfig to throw');
    } catch (error) {
      expect(error).toBeInstanceOf(ConfigValidationError);
      const message = (error as Error).message;
      expect(message).toMatch(/PORT/);
      expect(message).not.toContain('SuperSecretPassword');
      expect(message).not.toContain('not-a-port-secret');
    }
  });

  it('rejects an unknown APP_ENV', () => {
    expect(() => loadConfig({ ...validDev, APP_ENV: 'qa' })).toThrow(/APP_ENV/);
  });

  it('applies the job defaults', () => {
    expect(loadConfig(validDev)).toMatchObject({
      JOBS_CONCURRENCY: 4,
      JOBS_POLL_INTERVAL_MS: 1000,
      JOBS_LEASE_MS: 60_000,
      JOBS_BACKOFF_BASE_MS: 30_000,
      JOBS_BACKOFF_MAX_MS: 3_600_000,
      JOBS_SHUTDOWN_GRACE_MS: 25_000,
      JOBS_AUTOSTART: true,
    });
  });

  it('parses JOBS_AUTOSTART from only the two boolean strings', () => {
    expect(loadConfig({ ...validDev, JOBS_AUTOSTART: 'true' })).toMatchObject({ JOBS_AUTOSTART: true });
    expect(loadConfig({ ...validDev, JOBS_AUTOSTART: 'false' })).toMatchObject({ JOBS_AUTOSTART: false });
    expect(() => loadConfig({ ...validDev, JOBS_AUTOSTART: 'yes' })).toThrow(/JOBS_AUTOSTART/);
  });

  it('requires the backoff max to be at least the base', () => {
    const env = { ...validDev, JOBS_BACKOFF_BASE_MS: '1000' };
    expect(() => loadConfig({ ...env, JOBS_BACKOFF_MAX_MS: '999' })).toThrow(/JOBS_BACKOFF_MAX_MS/);
    expect(loadConfig({ ...env, JOBS_BACKOFF_MAX_MS: '1000' })).toMatchObject({ JOBS_BACKOFF_MAX_MS: 1000 });
  });

  it.each(['staging', 'prod'])('requires https admin origins in %s', (appEnv) => {
    expect(() => loadConfig({ ...validDev, APP_ENV: appEnv })).toThrow(/ADMIN_ORIGINS/);
    expect(() => loadConfig({ ...validDev, APP_ENV: appEnv, ADMIN_ORIGINS: 'http://admin.example' })).toThrow(
      /ADMIN_ORIGINS/,
    );
    expect(
      loadConfig({
        ...validDev,
        APP_ENV: appEnv,
        STORAGE_DRIVER: 's3',
        ADMIN_ORIGINS: 'https://admin.example',
        FIREBASE_CREDENTIALS_JSON: testCredentials(),
      }).ADMIN_ORIGINS,
    ).toEqual(['https://admin.example']);
  });

  it('requires Firebase credentials in staging and prod, with a matching project id (FR-001, FR-110)', () => {
    const credentials = testCredentials();
    expect(() =>
      loadConfig({ ...validDev, APP_ENV: 'staging', ADMIN_ORIGINS: 'https://admin.example' }),
    ).toThrow(/FIREBASE_CREDENTIALS_JSON/);
    expect(() =>
      loadConfig({
        ...validDev,
        APP_ENV: 'prod',
        STORAGE_DRIVER: 's3',
        ADMIN_ORIGINS: 'https://admin.example',
        FIREBASE_CREDENTIALS_JSON: credentials,
      }),
    ).not.toThrow();
    expect(() =>
      loadConfig({
        ...validDev,
        APP_ENV: 'prod',
        STORAGE_DRIVER: 's3',
        ADMIN_ORIGINS: 'https://admin.example',
        FIREBASE_CREDENTIALS_JSON: credentials.replace('yoga-test', 'other-project'),
      }),
    ).toThrow(/FIREBASE_CREDENTIALS_JSON/);
  });

  it('rejects the Firebase emulator in staging and prod and enforces freshness range (FR-001, FR-110)', () => {
    for (const APP_ENV of ['staging', 'prod'] as const) {
      expect(() =>
        loadConfig({
          ...validDev,
          APP_ENV,
          STORAGE_DRIVER: 's3',
          ADMIN_ORIGINS: 'https://admin.example',
          FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099',
        }),
      ).toThrow(/FIREBASE_AUTH_EMULATOR_HOST/);
    }
    expect(() => loadConfig({ ...validDev, AUTH_FRESHNESS_SECONDS: '59' })).toThrow(/AUTH_FRESHNESS_SECONDS/);
    expect(loadConfig({ ...validDev, AUTH_FRESHNESS_SECONDS: '600' }).AUTH_FRESHNESS_SECONDS).toBe(600);
  });

  describe('ConfigModule', () => {
    const saved = { ...process.env };
    afterEach(() => {
      process.env = { ...saved };
    });

    it('fails module boot when process.env lacks a required secret', async () => {
      process.env = { APP_ENV: 'dev', MONGODB_DB: 'yoga_dev' };
      await expect(Test.createTestingModule({ imports: [ConfigModule] }).compile()).rejects.toThrow(
        ConfigValidationError,
      );
    });
  });
});
