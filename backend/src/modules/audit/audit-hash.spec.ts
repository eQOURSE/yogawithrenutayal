import { ObjectId } from 'mongodb';
import { canonicalize, computeHash } from './audit-hash';

describe('FR-117 audit hashing', () => {
  it('is key-order independent and handles Date and ObjectId', () => {
    const id = new ObjectId('507f1f77bcf86cd799439011');
    expect(canonicalize({ b: 2, a: 1, at: new Date('2026-01-01T00:00:00.000Z'), id })).toBe(
      '{"a":1,"at":"2026-01-01T00:00:00.000Z","b":2,"id":"507f1f77bcf86cd799439011"}',
    );
    expect(canonicalize({ a: 1, b: 2 })).toBe(canonicalize({ b: 2, a: 1 }));
  });

  it('changes when any field changes', () => {
    const base = { seq: 1, prevHash: '0'.repeat(64), action: 'staff.sign_in' };
    expect(computeHash(base)).not.toBe(computeHash({ ...base, action: 'staff.sign_out' }));
  });

  it('FR-117 canonicalizes arrays and drops undefined nested keys', () => {
    expect(canonicalize({ values: [1, { keep: true }], nested: { omit: undefined, keep: 'x' } })).toBe(
      '{"nested":{"keep":"x"},"values":[1,{"keep":true}]}',
    );
  });
});
