import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

export const studentAdminMigration: Migration = {
  version: '0008',
  name: 'student-admin',
  async up(db: Db) {
    await db
      .collection('student_accounts')
      .createIndex({ status: 1, createdAt: -1 }, { name: 'student_status_created_at' });
    await db
      .collection('student_accounts')
      .createIndex({ fullName: 1 }, { name: 'student_full_name', collation: { locale: 'en', strength: 2 } });
  },
  async down(db: Db) {
    await db
      .collection('student_accounts')
      .dropIndex('student_status_created_at')
      .catch((error: unknown) => {
        if ((error as { code?: string }).code !== 'IndexNotFound') throw error;
      });
    await db
      .collection('student_accounts')
      .dropIndex('student_full_name')
      .catch((error: unknown) => {
        if ((error as { code?: string }).code !== 'IndexNotFound') throw error;
      });
  },
};
