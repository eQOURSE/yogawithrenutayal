import * as staffToken from '../../scripts/dev/staff-token';

describe('dev staff token CLI arguments (FR-110)', () => {
  it('returns the ID token without notes in the shared token helper (FR-110)', async () => {
    const originalFetch = global.fetch;
    global.fetch = jest
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ idToken: 'id-token-secret' }), { status: 200 }));
    await expect(staffToken.getStaffIdToken('owner@example.test', 'password')).resolves.toBe(
      'id-token-secret',
    );
    global.fetch = originalFetch;
  });

  it('uses the shared parser and reports the PowerShell hint without echoing values (FR-110)', async () => {
    const email = 'owner@example.test';
    const main = staffToken.main;
    await expect(main([email])).rejects.toThrow(
      /Flags were not received.*npm run dev:staff-token '--' --email/,
    );
  });
});
