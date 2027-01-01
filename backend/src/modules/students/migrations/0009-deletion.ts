import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

const accountIndexes = 'student_accounts';

async function dropIndex(db: Db, name: string) {
  try {
    await db.collection(accountIndexes).dropIndex(name);
  } catch (error: unknown) {
    const code = (error as { code?: string | number }).code;
    if (code !== 'IndexNotFound' && code !== 27) throw error;
  }
}

export const deletionMigration: Migration = {
  version: '0009',
  name: 'deletion',
  async up(db) {
    await dropIndex(db, 'student_firebase_uid');
    await dropIndex(db, 'student_phone_number');
    await db.collection(accountIndexes).createIndex(
      { firebaseUid: 1 },
      {
        unique: true,
        name: 'student_firebase_uid',
        partialFilterExpression: { firebaseUid: { $exists: true } },
      },
    );
    await db.collection(accountIndexes).createIndex(
      { phoneNumber: 1 },
      {
        unique: true,
        name: 'student_phone_number',
        partialFilterExpression: { phoneNumber: { $exists: true } },
      },
    );
    await db
      .collection(accountIndexes)
      .createIndex({ status: 1, purgeAfter: 1 }, { name: 'student_status_purge_after' });
  },
  async down(db) {
    await dropIndex(db, 'student_firebase_uid');
    await dropIndex(db, 'student_phone_number');
    await dropIndex(db, 'student_status_purge_after');
    await db
      .collection(accountIndexes)
      .createIndex({ firebaseUid: 1 }, { unique: true, name: 'student_firebase_uid' });
    await db
      .collection(accountIndexes)
      .createIndex({ phoneNumber: 1 }, { unique: true, name: 'student_phone_number' });
  },
};
