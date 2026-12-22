import { MIGRATIONS } from './index';
import { MigrationRunner } from './migration-runner';
import { openTestDatabase, type TestDatabase } from '../../../../test/support/mongo';

describe('FR-001, FR-003, FR-006 and FR-131 migration 0007 students', () => {
  let database: TestDatabase;

  beforeAll(async () => {
    database = await openTestDatabase('students-migration');
  });

  afterAll(async () => database.drop());

  it('registers 0007 and creates idempotent student collections and indexes', async () => {
    expect(MIGRATIONS.map((migration) => migration.version)).toContain('0007');
    const runner = new MigrationRunner(database.db, MIGRATIONS, () => new Date('2026-12-16T00:00:00.000Z'));
    await expect(runner.up()).resolves.toContain('0007');
    await expect(database.db.listCollections({ name: 'student_accounts' }).hasNext()).resolves.toBe(true);
    await expect(database.db.listCollections({ name: 'student_sessions' }).hasNext()).resolves.toBe(true);
    await expect(database.db.listCollections({ name: 'policy_acceptances' }).hasNext()).resolves.toBe(true);
    await expect(runner.up()).resolves.toEqual([]);
    const versionsToRevert = MIGRATIONS.map(({ version }) => version)
      .filter((version) => version >= '0007')
      .reverse();
    await expect(runner.down(versionsToRevert.length)).resolves.toEqual(versionsToRevert);
  });
});
