import { openTestDatabase, TestDatabase } from '../../../../test/support/mongo';
import { MIGRATIONS } from './index';
import { Migration, MigrationLockedError, MigrationRunner } from './migration-runner';

const fixtures: Migration[] = [
  {
    version: '0001',
    name: 'create-widgets',
    async up(db) {
      await db.createCollection('widgets');
      await db.collection('widgets').createIndex({ code: 1 }, { unique: true, name: 'code_unique' });
    },
    async down(db) {
      await db.collection('widgets').drop();
    },
  },
  {
    version: '0002',
    name: 'widgets-by-owner',
    async up(db) {
      await db.collection('widgets').createIndex({ ownerId: 1 }, { name: 'owner' });
    },
    async down(db) {
      await db.collection('widgets').dropIndex('owner');
    },
  },
];

async function indexNames(t: TestDatabase, collection: string): Promise<string[]> {
  const exists = await t.db.listCollections({ name: collection }).hasNext();
  if (!exists) return [];
  return (await t.db.collection(collection).indexes()).map((i) => i.name ?? '');
}

const fixedNow = () => new Date('2026-12-10T00:00:00.000Z');

describe('MigrationRunner (foundation)', () => {
  let t: TestDatabase;

  beforeEach(async () => {
    t = await openTestDatabase('mig');
  });

  afterEach(async () => {
    await t.drop();
  });

  it('applies pending migrations in order and records them', async () => {
    const runner = new MigrationRunner(t.db, fixtures, fixedNow);
    expect(await runner.up()).toEqual(['0001', '0002']);
    expect(await indexNames(t, 'widgets')).toEqual(expect.arrayContaining(['code_unique', 'owner']));
    const status = await runner.status();
    expect(status.map((s) => [s.version, s.applied])).toEqual([
      ['0001', true],
      ['0002', true],
    ]);
  });

  it('is a no-op when everything is applied', async () => {
    const runner = new MigrationRunner(t.db, fixtures, fixedNow);
    await runner.up();
    expect(await runner.up()).toEqual([]);
  });

  it('reverts the latest migration with down()', async () => {
    const runner = new MigrationRunner(t.db, fixtures, fixedNow);
    await runner.up();
    expect(await runner.down()).toEqual(['0002']);
    expect(await indexNames(t, 'widgets')).not.toContain('owner');
    expect(await runner.down(5)).toEqual(['0001']);
    expect(await indexNames(t, 'widgets')).toEqual([]);
    expect(await runner.status()).toEqual([
      { version: '0001', name: 'create-widgets', applied: false },
      { version: '0002', name: 'widgets-by-owner', applied: false },
    ]);
  });

  it('stops at the first failure and keeps earlier migrations recorded', async () => {
    const failing: Migration = {
      version: '0003',
      name: 'fails',
      up: () => Promise.reject(new Error('index build failed')),
      down: () => Promise.resolve(),
    };
    const runner = new MigrationRunner(t.db, [...fixtures, failing], fixedNow);
    await expect(runner.up()).rejects.toThrow('index build failed');
    const applied = (await runner.status()).filter((s) => s.applied).map((s) => s.version);
    expect(applied).toEqual(['0001', '0002']);
  });

  it('refuses to run while another runner holds the lock', async () => {
    const holder = new MigrationRunner(t.db, fixtures, fixedNow);
    await holder.acquireLock();
    const other = new MigrationRunner(t.db, fixtures, fixedNow);
    await expect(other.up()).rejects.toBeInstanceOf(MigrationLockedError);
    await holder.releaseLock();
    expect(await other.up()).toEqual(['0001', '0002']);
  });

  it('takes over a lock that has expired', async () => {
    const stale = new MigrationRunner(t.db, fixtures, () => new Date('2026-12-09T00:00:00.000Z'));
    await stale.acquireLock();
    const runner = new MigrationRunner(t.db, fixtures, fixedNow);
    expect(await runner.up()).toEqual(['0001', '0002']);
  });

  it('rejects registries with duplicate or unordered versions', () => {
    expect(() => new MigrationRunner(t.db, [fixtures[1]!, fixtures[0]!], fixedNow)).toThrow(/order/);
    expect(() => new MigrationRunner(t.db, [fixtures[0]!, fixtures[0]!], fixedNow)).toThrow(/order/);
  });

  it('runs the real registry up and then fully down', async () => {
    const runner = new MigrationRunner(t.db, MIGRATIONS, fixedNow);
    expect(await runner.up()).toEqual(MIGRATIONS.map((m) => m.version));
    if (MIGRATIONS.length > 0) {
      expect(await runner.down(MIGRATIONS.length)).toEqual(MIGRATIONS.map((m) => m.version).reverse());
    }
    expect((await runner.status()).every((s) => !s.applied)).toBe(true);
  });
});
