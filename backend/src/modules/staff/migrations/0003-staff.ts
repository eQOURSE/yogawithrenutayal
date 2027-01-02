import type { Db } from 'mongodb';
import type { Migration } from '../../../core/database/migrations/migration-runner';

export const staffMigration: Migration = {
  version: '0003',
  name: 'staff',
  async up(db: Db) {
    for (const name of ['staff_accounts', 'staff_sessions', 'rate_limits']) {
      const exists = (await db.listCollections({ name }).toArray()).length > 0;
      if (!exists) await db.createCollection(name);
    }
    await db
      .collection('staff_accounts')
      .createIndex({ firebaseUid: 1 }, { unique: true, name: 'firebase_uid_unique' });
    await db
      .collection('staff_accounts')
      .createIndex({ phoneNumber: 1 }, { unique: true, name: 'phone_unique' });
    await db
      .collection('staff_accounts')
      .createIndex({ email: 1 }, { unique: true, sparse: true, name: 'email_unique_sparse' });
    await db.collection('staff_sessions').createIndex({ staffId: 1 }, { name: 'staff_id' });
    await db
      .collection('staff_sessions')
      .createIndex({ absoluteExpiresAt: 1 }, { expireAfterSeconds: 0, name: 'absolute_expires_ttl' });
    await db
      .collection('rate_limits')
      .createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0, name: 'expires_ttl' });
  },
  async down(db: Db) {
    for (const name of ['staff_accounts', 'staff_sessions', 'rate_limits']) {
      await db
        .collection(name)
        .drop()
        .catch((error: unknown) => {
          if ((error as { code?: number }).code !== 26) throw error;
        });
    }
  },
};
