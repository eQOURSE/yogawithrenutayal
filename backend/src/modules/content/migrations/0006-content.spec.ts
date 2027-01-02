import { MigrationRunner } from '../../../core/database/migrations/migration-runner';
import { MIGRATIONS } from '../../../core/database/migrations';
import { openTestDatabase, type TestDatabase } from '../../../../test/support/mongo';

describe('FR-130 migration 0006 content', () => {
  let testDatabase: TestDatabase;

  beforeAll(async () => {
    testDatabase = await openTestDatabase('content-migration');
  });

  afterAll(async () => {
    await testDatabase.drop();
  });

  it('FR-130 is registered and creates idempotent content collections and indexes', async () => {
    expect(MIGRATIONS.map((migration) => migration.version)).toContain('0006');

    const runner = new MigrationRunner(
      testDatabase.db,
      MIGRATIONS.filter((migration) => migration.version <= '0006'),
      () => new Date('2026-01-01T00:00:00Z'),
    );
    await expect(runner.up()).resolves.toContain('0006');

    const collectionNames = (await testDatabase.db.listCollections().toArray()).map(
      (collection) => collection.name,
    );
    expect(collectionNames).toEqual(expect.arrayContaining(['faq_categories', 'faqs', 'policy_documents']));

    const policyIndexes = await testDatabase.db.collection('policy_documents').indexes();
    expect(policyIndexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { type: 1, version: 1 }, unique: true }),
        expect.objectContaining({
          key: { type: 1 },
          unique: true,
          partialFilterExpression: { status: 'published' },
        }),
        expect.objectContaining({
          key: { type: 1 },
          unique: true,
          partialFilterExpression: { status: 'draft' },
        }),
      ]),
    );

    const before = await testDatabase.db.collection('policy_documents').indexes();
    await expect(runner.up()).resolves.toEqual([]);
    await expect(testDatabase.db.collection('policy_documents').indexes()).resolves.toEqual(before);

    await expect(runner.down()).resolves.toContain('0006');
    await expect(runner.down()).resolves.toContain('0005');
  });

  it('FR-130 treats already-existing content collections as idempotent', async () => {
    const indexes = { createIndex: jest.fn().mockResolvedValue('index') };
    const db = {
      createCollection: jest.fn().mockRejectedValue({ code: 48 }),
      collection: jest.fn().mockReturnValue(indexes),
      dropCollection: jest.fn().mockRejectedValue({ code: 26 }),
    } as never;

    await expect((await import('./0006-content')).contentMigration.up(db)).resolves.toBeUndefined();
    await expect((await import('./0006-content')).contentMigration.down(db)).resolves.toBeUndefined();
    expect(indexes.createIndex).toHaveBeenCalled();
  });

  it('FR-130 propagates unexpected collection errors', async () => {
    const db = {
      createCollection: jest.fn().mockRejectedValue({ code: 1 }),
      dropCollection: jest.fn().mockRejectedValue({ code: 1 }),
    } as never;
    const { contentMigration } = await import('./0006-content');
    await expect(contentMigration.up(db)).rejects.toMatchObject({ code: 1 });
    await expect(contentMigration.down(db)).rejects.toMatchObject({ code: 1 });
  });
});
