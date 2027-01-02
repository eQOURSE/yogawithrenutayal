import {
  createCsrfToken,
  createStaffSessionToken,
  hashStaffSessionToken,
  safeEqualText,
} from './staff.crypto';

describe('staff session crypto (FR-110, FR-111)', () => {
  it('creates opaque 32-byte tokens and stores only their hash', () => {
    const token = createStaffSessionToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(hashStaffSessionToken(token)).toHaveLength(64);
  });

  it('binds CSRF tokens to the hashed session id and compares in constant time', () => {
    const token = createCsrfToken('a'.repeat(32), 'b'.repeat(64));
    expect(safeEqualText(token, token)).toBe(true);
    expect(safeEqualText(token, `${token}x`)).toBe(false);
    expect(createCsrfToken('a'.repeat(32), 'c'.repeat(64))).not.toBe(token);
  });
});
