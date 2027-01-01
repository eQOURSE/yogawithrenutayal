import { staffMigration } from './0003-staff';
import { openTestDatabase } from '../../../../test/support/mongo';

describe('staff migration (FR-110, FR-111, FR-114)', () => {
  it('creates idempotent collections and required indexes', async () => {
    const database = await openTestDatabase('staff-migration');
    try {
      await staffMigration.up(database.db);
      await staffMigration.up(database.db);
      expect(await database.db.collection('staff_accounts').listIndexes().toArray()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'firebase_uid_unique', unique: true }),
          expect.objectContaining({ name: 'phone_unique', unique: true }),
        ]),
      );
      expect(await database.db.collection('staff_sessions').listIndexes().toArray()).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ name: 'absolute_expires_ttl', expireAfterSeconds: 0 }),
        ]),
      );
    } finally {
      await database.drop();
    }
  });
});
