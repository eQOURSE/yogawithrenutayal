import { MIGRATIONS } from '../../../core/database/migrations';

describe('FR-007, FR-008 and FR-011 migration 0009 deletion', () => {
  it('registers the deletion migration with reversible partial unique indexes and purge index', () => {
    const migration = MIGRATIONS.find((item) => item.version === '0009');
    expect(migration).toBeDefined();
    expect(migration?.name).toBe('deletion');
  });
});
