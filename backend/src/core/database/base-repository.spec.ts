import { ObjectId } from 'mongodb';
import { openTestDatabase, TestDatabase } from '../../../test/support/mongo';
import { BaseRepository, parseObjectId } from './base-repository';
import { TransactionRunner } from './transaction-runner';

interface Widget {
  _id?: ObjectId;
  code: string;
}

class WidgetRepository extends BaseRepository<Widget> {
  constructor(t: TestDatabase) {
    super(t.db, 'widgets');
  }
  insert(code: string, session?: Parameters<BaseRepository<Widget>['opts']>[0]) {
    return this.collection.insertOne({ code }, this.opts(session));
  }
  count() {
    return this.collection.countDocuments();
  }
}

describe('BaseRepository (foundation)', () => {
  let t: TestDatabase;

  beforeAll(async () => {
    t = await openTestDatabase('repo');
    await t.db.createCollection('widgets');
  });

  afterAll(async () => {
    await t.drop();
  });

  it('participates in the caller transaction when given a session', async () => {
    const repo = new WidgetRepository(t);
    await expect(
      new TransactionRunner(t.client).run(async (session) => {
        await repo.insert('a', session);
        throw new Error('abort');
      }),
    ).rejects.toThrow('abort');
    expect(await repo.count()).toBe(0);
    await repo.insert('b');
    expect(await repo.count()).toBe(1);
  });

  describe('parseObjectId', () => {
    it('parses a 24-hex string', () => {
      const id = new ObjectId();
      expect(parseObjectId(id.toHexString())?.equals(id)).toBe(true);
    });

    it.each(['', 'abc', '123456789012', 'zzzzzzzzzzzzzzzzzzzzzzzz', '507f1f77bcf86cd7994390111'])(
      'rejects %p',
      (v) => {
        expect(parseObjectId(v)).toBeNull();
      },
    );
  });
});
