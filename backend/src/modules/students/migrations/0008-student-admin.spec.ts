import { openTestDatabase } from '../../../../test/support/mongo';
import { MIGRATIONS } from '../../../core/database/migrations';
import { studentAdminMigration } from './0008-student-admin';

describe('Student admin migration (FR-112)', () => {
  it('FR-112 registers migration 0008 and creates the student admin indexes idempotently', async () => {
    const migration = MIGRATIONS.find((item) => item.version === '0008');
    expect(migration).toBeDefined();
    const database = await openTestDatabase('student-admin-migration');
    try {
      await migration!.up(database.db);
      await migration!.up(database.db);
      const indexes = await database.db.collection('student_accounts').indexes();
      expect(indexes).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ key: { status: 1, createdAt: -1 } }),
          expect.objectContaining({ key: { fullName: 1 } }),
        ]),
      );
      await studentAdminMigration.down(database.db);
    } finally {
      await database.drop();
    }
  });
});
