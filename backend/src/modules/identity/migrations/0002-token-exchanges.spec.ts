import { openTestDatabase, TestDatabase } from '../../../../test/support/mongo';
import { tokenExchangesMigration } from './0002-token-exchanges';

describe('migration 0002 token exchanges (FR-001, FR-110)', () => {
  let t: TestDatabase;
  beforeAll(async () => {
    t = await openTestDatabase('migration_0002');
  });
  afterAll(async () => t.drop());

  it('creates the collection and named TTL index (FR-001)', async () => {
    await tokenExchangesMigration.up(t.db);
    const indexes = await t.db.collection('token_exchanges').listIndexes().toArray();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: 'expires_ttl', key: { expiresAt: 1 }, expireAfterSeconds: 0 }),
      ]),
    );
    await tokenExchangesMigration.up(t.db);
    await tokenExchangesMigration.down(t.db);
    expect(await t.db.listCollections({ name: 'token_exchanges' }).hasNext()).toBe(false);
  });
});
