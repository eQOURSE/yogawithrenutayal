import { rolesMigration } from './0004-roles';

describe('roles migration (FR-109)', () => {
  it('registers the 0004 roles migration', () => {
    expect(rolesMigration.version).toBe('0004');
  });
});
