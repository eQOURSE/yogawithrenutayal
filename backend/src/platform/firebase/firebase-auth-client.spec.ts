import type { AppConfig } from '../../core/config/config.schema';
import { Logger } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { FirebaseAuthClientImpl } from './firebase-auth-client';

const mockAuth = { verifyIdToken: jest.fn() };
const mockGetApps = jest.fn();
const mockInitializeApp = jest.fn();
const mockCert = jest.fn();
const mockGetAuth = jest.fn((_app?: unknown) => mockAuth);

jest.mock('firebase-admin/app', () => ({
  cert: (...args: unknown[]) => {
    mockCert(...args);
    return {};
  },
  getApps: () => mockGetApps() as { name: string }[],
  initializeApp: (...args: unknown[]) => {
    mockInitializeApp(...args);
    return { name: 'yoga-backend-identity' };
  },
}));
jest.mock('firebase-admin/auth', () => ({
  getAuth: (app: unknown) => {
    mockGetAuth(app);
    return mockAuth;
  },
}));

const config = (overrides: Partial<AppConfig> = {}): AppConfig => ({
  APP_ENV: 'test',
  PORT: 0,
  LOG_LEVEL: 'info',
  MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  MONGODB_DB: 'yoga_test',
  ADMIN_ORIGINS: [],
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: 2000,
  TRUST_PROXY_HOPS: 0,
  JOBS_CONCURRENCY: 4,
  JOBS_POLL_INTERVAL_MS: 1000,
  JOBS_LEASE_MS: 60_000,
  JOBS_BACKOFF_BASE_MS: 30_000,
  JOBS_BACKOFF_MAX_MS: 3_600_000,
  JOBS_SHUTDOWN_GRACE_MS: 25_000,
  JOBS_AUTOSTART: false,
  DEV_ENTITLE_ALL_STUDENTS: false,
  FIREBASE_PROJECT_ID: 'yoga-test',
  AUTH_FRESHNESS_SECONDS: 300,
  STAFF_CSRF_SECRET: 'test-only-staff-csrf-secret-0123456789012345',
  ...overrides,
});

describe('FirebaseAuthClientImpl (FR-001, FR-110)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockGetApps.mockReturnValue([]);
    mockInitializeApp.mockReturnValue({ name: 'yoga-backend-identity' });
    mockAuth.verifyIdToken.mockResolvedValue({});
  });

  it('lazily initializes without credentials and forwards verification (FR-001)', async () => {
    const client = new FirebaseAuthClientImpl(config());
    await client.verifyIdToken('token', false);
    await client.verifyIdToken('token');
    expect(mockInitializeApp).toHaveBeenCalledWith({ projectId: 'yoga-test' }, 'yoga-backend-identity');
    expect(mockGetAuth).toHaveBeenCalled();
    expect(mockAuth.verifyIdToken).toHaveBeenCalledWith('token', false);
  });

  it('uses the existing named app and service-account credentials (FR-110)', async () => {
    const existing = { name: 'yoga-backend-identity' };
    mockGetApps.mockReturnValue([existing]);
    const credentials = JSON.stringify({
      project_id: 'yoga-test',
      client_email: 'firebase@example.test',
      private_key: 'private-key',
    });
    await new FirebaseAuthClientImpl(config({ FIREBASE_CREDENTIALS_JSON: credentials })).verifyIdToken(
      'token',
      true,
    );
    expect(mockInitializeApp).not.toHaveBeenCalled();
    expect(mockCert).not.toHaveBeenCalled();
    expect(mockGetAuth).toHaveBeenCalledWith(existing);
  });

  it('creates a credentialed app when no named app exists (FR-110)', async () => {
    const credentials = JSON.stringify({
      project_id: 'yoga-test',
      client_email: 'firebase@example.test',
      private_key: 'private-key',
    });
    await new FirebaseAuthClientImpl(config({ FIREBASE_CREDENTIALS_JSON: credentials })).verifyIdToken(
      'token',
      true,
    );
    expect(mockCert).toHaveBeenCalledWith({
      projectId: 'yoga-test',
      clientEmail: 'firebase@example.test',
      privateKey: 'private-key',
    });
    expect(mockInitializeApp).toHaveBeenCalled();
  });

  it('warns when the Firebase Auth emulator is enabled (FR-001, FR-110)', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const client = new FirebaseAuthClientImpl(config({ FIREBASE_AUTH_EMULATOR_HOST: '127.0.0.1:9099' }));
    expect(client).toBeDefined();
    expect(warn).toHaveBeenCalledWith('Firebase Auth emulator is enabled; tokens are not signature-checked');
    warn.mockRestore();
  });

  it('keeps the emulator disabled by default in .env.example (FR-001)', () => {
    const example = readFileSync(path.resolve(__dirname, '../../../.env.example'), 'utf8');
    expect(example).toMatch(/FIREBASE_AUTH_EMULATOR_HOST=\r?\n/);
  });
});
