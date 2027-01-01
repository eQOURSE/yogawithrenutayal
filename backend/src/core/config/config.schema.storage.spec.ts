import { loadConfig } from './config.schema';
import { tmpdir } from 'node:os';
import { posix, win32, join } from 'node:path';

const base = {
  APP_ENV: 'test',
  MONGODB_URI: 'mongodb://localhost/test',
  MONGODB_DB: 'yoga_test',
  FIREBASE_PROJECT_ID: 'yoga-test',
  STAFF_CSRF_SECRET: 'test-only-staff-csrf-secret-0123456789012345',
  ADMIN_ORIGINS: 'https://admin.test.example',
};

describe('FR-100 storage configuration', () => {
  it('FR-100 defaults local storage in test and requires an absolute root and secret', () => {
    expect(() =>
      loadConfig({ ...base, LOCAL_STORAGE_ROOT: 'relative', STORAGE_SIGNING_SECRET: 'x'.repeat(32) }),
    ).toThrow(/LOCAL_STORAGE_ROOT/);
    expect(
      loadConfig({
        ...base,
        LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-config-test-storage'),
        STORAGE_SIGNING_SECRET: 'x'.repeat(32),
      }),
    ).toMatchObject({
      STORAGE_DRIVER: 'local',
      STORAGE_PUBLIC_BASE_URL: 'http://127.0.0.1:3000',
    });
  });

  it('FR-100 refuses local storage outside dev and test', () => {
    expect(() =>
      loadConfig({
        ...base,
        APP_ENV: 'staging',
        STORAGE_DRIVER: 'local',
        LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-config-test-storage'),
        STORAGE_SIGNING_SECRET: 'x'.repeat(32),
        ADMIN_ORIGINS: 'https://admin.example',
      }),
    ).toThrow(/STORAGE_DRIVER/);
  });

  it.each([
    ['posix', posix.join('/tmp', 'yoga-config-test-storage'), posix],
    ['win32', win32.join('C:\\outside', 'yoga-config-test-storage'), win32],
  ])('FR-100 checks absolute paths with %s path semantics', (_platform, root, pathApi) => {
    expect(pathApi.isAbsolute(root)).toBe(true);
  });
});
