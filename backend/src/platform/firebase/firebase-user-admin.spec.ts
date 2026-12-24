import type { AppConfig } from '../../core/config/config.schema';
import { FirebaseUserAdminImpl } from './firebase-user-admin';

const auth = {
  getUserByEmail: jest.fn(),
  getUserByPhoneNumber: jest.fn(),
  createUser: jest.fn(),
  updateUser: jest.fn(),
};
const getApps = jest.fn();
const initializeApp = jest.fn((..._args: unknown[]): { name: string } => ({ name: 'test-app' }));
const cert = jest.fn((..._args: unknown[]): Record<string, never> => ({}));
jest.mock('firebase-admin/app', () => ({
  getApps: (): Array<{ name: string }> => getApps() as Array<{ name: string }>,
  initializeApp: (config: unknown, name: string) => initializeApp(config, name),
  cert: (config: unknown) => cert(config),
}));
jest.mock('firebase-admin/auth', () => ({ getAuth: () => auth }));

const config = (credentials?: string): AppConfig => ({
  APP_ENV: 'test',
  PORT: 0,
  LOG_LEVEL: 'info',
  MONGODB_URI: 'mongodb://127.0.0.1:1/unused',
  MONGODB_DB: 'test',
  FIREBASE_PROJECT_ID: 'project',
  FIREBASE_CREDENTIALS_JSON: credentials,
  FIREBASE_AUTH_EMULATOR_HOST: undefined,
  AUTH_FRESHNESS_SECONDS: 300,
  STAFF_CSRF_SECRET: 'a'.repeat(32),
  ADMIN_ORIGINS: [],
  TRUST_PROXY_HOPS: 0,
  MONGODB_SERVER_SELECTION_TIMEOUT_MS: 2000,
  JOBS_CONCURRENCY: 1,
  JOBS_POLL_INTERVAL_MS: 1000,
  JOBS_LEASE_MS: 5000,
  JOBS_BACKOFF_BASE_MS: 1000,
  JOBS_BACKOFF_MAX_MS: 2000,
  JOBS_SHUTDOWN_GRACE_MS: 1000,
  JOBS_AUTOSTART: false,
  DEV_ENTITLE_ALL_STUDENTS: false,
});

describe('FirebaseUserAdmin (FR-110, FR-114)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getApps.mockReturnValue([]);
  });

  it('maps missing users to undefined and delegates CRUD (FR-114)', async () => {
    const missing = Object.assign(new Error('missing'), { code: 'auth/user-not-found' });
    auth.getUserByEmail.mockRejectedValueOnce(missing);
    auth.getUserByPhoneNumber.mockResolvedValueOnce({ uid: 'u' });
    auth.createUser.mockResolvedValueOnce({ uid: 'created' });
    auth.updateUser.mockResolvedValueOnce({ uid: 'updated' });
    const client = new FirebaseUserAdminImpl(config());
    await expect(client.getUserByEmail('a@example.test')).resolves.toBeUndefined();
    await expect(client.getUserByPhoneNumber('+911234567890')).resolves.toEqual({ uid: 'u' });
    await expect(client.createUser({ email: 'a@example.test' })).resolves.toEqual({ uid: 'created' });
    await expect(client.updateUser('u', { displayName: 'A' })).resolves.toEqual({ uid: 'updated' });
  });

  it('uses named apps and service-account credentials (FR-110)', async () => {
    getApps.mockReturnValue([{ name: 'named' }]);
    const client = new FirebaseUserAdminImpl(
      config(JSON.stringify({ project_id: 'project', client_email: 'x', private_key: 'key' })),
      'named',
    );
    await client.getUserByEmail('a@example.test');
    expect(initializeApp).not.toHaveBeenCalled();
    expect(cert).not.toHaveBeenCalled();
  });

  it('initializes a project app without credentials and propagates non-missing errors (FR-114)', async () => {
    getApps.mockReturnValue([]);
    auth.getUserByEmail.mockRejectedValueOnce(new Error('firebase-down'));
    const client = new FirebaseUserAdminImpl(config());
    await expect(client.getUserByEmail('a@example.test')).rejects.toThrow('firebase-down');
    expect(initializeApp).toHaveBeenCalled();
    const withCredentials = new FirebaseUserAdminImpl(
      config(JSON.stringify({ project_id: 'project', client_email: 'x', private_key: 'key' })),
      'credentials-app',
    );
    auth.getUserByPhoneNumber.mockResolvedValueOnce({ uid: 'u' });
    await withCredentials.getUserByPhoneNumber('+911234567890');
    expect(cert).toHaveBeenCalled();
  });
});
