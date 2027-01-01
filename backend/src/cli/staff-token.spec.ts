import * as staffToken from '../../scripts/dev/staff-token';

describe('dev staff token CLI arguments (FR-110)', () => {
  it('returns the ID token without notes in the shared token helper (FR-110)', async () => {
    const originalFetch = global.fetch;
    const originalKey = process.env.FIREBASE_WEB_API_KEY;
    process.env.FIREBASE_WEB_API_KEY = 'test-api-key';
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ idToken: 'id-token-secret' }), { status: 200 }));
    await expect(staffToken.getStaffIdToken('owner@example.test', 'password')).resolves.toBe(
      'id-token-secret',
    );
    global.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.FIREBASE_WEB_API_KEY;
    else process.env.FIREBASE_WEB_API_KEY = originalKey;
  });

  it('prints only the ID token on stdout (FR-110)', async () => {
    const originalFetch = global.fetch;
    const originalEnv = {
      app: process.env.APP_ENV,
      password: process.env.DEV_STAFF_PASSWORD,
      key: process.env.FIREBASE_WEB_API_KEY,
    };
    process.env.APP_ENV = 'test';
    process.env.DEV_STAFF_PASSWORD = 'test-password';
    process.env.FIREBASE_WEB_API_KEY = 'test-api-key';
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ idToken: 'id-token-secret' }), { status: 200 }));
    const stdout = jest.spyOn(process.stdout, 'write').mockImplementation(() => true);
    const stderr = jest.spyOn(process.stderr, 'write').mockImplementation(() => true);
    await staffToken.main(['--email', 'owner@example.test']);
    expect(stdout).toHaveBeenCalledWith('id-token-secret\n');
    expect(stderr).not.toHaveBeenCalled();
    stdout.mockRestore();
    stderr.mockRestore();
    global.fetch = originalFetch;
    if (originalEnv.app === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = originalEnv.app;
    if (originalEnv.password === undefined) delete process.env.DEV_STAFF_PASSWORD;
    else process.env.DEV_STAFF_PASSWORD = originalEnv.password;
    if (originalEnv.key === undefined) delete process.env.FIREBASE_WEB_API_KEY;
    else process.env.FIREBASE_WEB_API_KEY = originalEnv.key;
  });

  it('uses the shared parser and reports the PowerShell hint without echoing values (FR-110)', async () => {
    const email = 'owner@example.test';
    const main = staffToken.main;
    await expect(main([email])).rejects.toThrow(
      /Flags were not received.*npm run dev:staff-token '--' --email/,
    );
  });
});
