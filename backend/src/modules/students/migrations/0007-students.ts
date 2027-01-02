import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

async function ensureCollection(db: Db, name: string) {
  try {
    await db.createCollection(name);
  } catch (error: unknown) {
    if ((error as { code?: number }).code !== 48) throw error;
  }
}

export const studentsMigration: Migration = {
  version: '0007',
  name: 'students',
  async up(db) {
    await ensureCollection(db, 'student_accounts');
    await ensureCollection(db, 'student_sessions');
    await ensureCollection(db, 'policy_acceptances');
    await db
      .collection('student_accounts')
      .createIndex({ firebaseUid: 1 }, { unique: true, name: 'student_firebase_uid' });
    await db
      .collection('student_accounts')
      .createIndex({ phoneNumber: 1 }, { unique: true, name: 'student_phone_number' });
    await db
      .collection('student_sessions')
      .createIndex({ tokenHash: 1 }, { unique: true, name: 'student_token_hash' });
    await db
      .collection('policy_acceptances')
      .createIndex({ accountId: 1, type: 1, version: 1 }, { unique: true, name: 'policy_acceptance_unique' });
  },
  async down(db) {
    for (const name of ['student_accounts', 'student_sessions', 'policy_acceptances']) {
      try {
        await db.dropCollection(name);
      } catch (error: unknown) {
        if ((error as { code?: number }).code !== 26) throw error;
      }
    }
  },
};
