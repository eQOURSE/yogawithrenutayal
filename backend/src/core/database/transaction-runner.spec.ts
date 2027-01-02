import { openTestDatabase, TestDatabase } from '../../../test/support/mongo';
import { TransactionRunner } from './transaction-runner';

describe('TransactionRunner (foundation)', () => {
  let t: TestDatabase;
  let runner: TransactionRunner;

  beforeAll(async () => {
    t = await openTestDatabase('txn');
    await t.db.createCollection('a');
    await t.db.createCollection('b');
    runner = new TransactionRunner(t.client);
  });

  afterAll(async () => {
    await t.drop();
  });

  beforeEach(async () => {
    await t.db.collection('a').deleteMany({});
    await t.db.collection('b').deleteMany({});
  });

  it('commits every write and returns the callback result', async () => {
    const result = await runner.run(async (session) => {
      await t.db.collection('a').insertOne({ k: 1 }, { session });
      await t.db.collection('b').insertOne({ k: 2 }, { session });
      return 'done';
    });
    expect(result).toBe('done');
    expect(await t.db.collection('a').countDocuments()).toBe(1);
    expect(await t.db.collection('b').countDocuments()).toBe(1);
  });

  it('rolls back every write when the callback throws', async () => {
    await expect(
      runner.run(async (session) => {
        await t.db.collection('a').insertOne({ k: 1 }, { session });
        await t.db.collection('b').insertOne({ k: 2 }, { session });
        throw new Error('boom');
      }),
    ).rejects.toThrow('boom');
    expect(await t.db.collection('a').countDocuments()).toBe(0);
    expect(await t.db.collection('b').countDocuments()).toBe(0);
  });

  it('rolls back when a unique index rejects a later write', async () => {
    await t.db.collection('b').createIndex({ k: 1 }, { unique: true });
    await t.db.collection('b').insertOne({ k: 9 });
    await expect(
      runner.run(async (session) => {
        await t.db.collection('a').insertOne({ k: 1 }, { session });
        await t.db.collection('b').insertOne({ k: 9 }, { session });
      }),
    ).rejects.toThrow(/duplicate key/);
    expect(await t.db.collection('a').countDocuments()).toBe(0);
    await t.db.collection('b').dropIndex('k_1');
  });

  it('isolates uncommitted writes from readers outside the transaction', async () => {
    await runner.run(async (session) => {
      await t.db.collection('a').insertOne({ k: 1 }, { session });
      expect(await t.db.collection('a').countDocuments()).toBe(0);
    });
    expect(await t.db.collection('a').countDocuments()).toBe(1);
  });
});
