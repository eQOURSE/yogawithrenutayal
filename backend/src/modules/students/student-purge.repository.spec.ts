import { ObjectId } from 'mongodb';
import { StudentRepository } from './student.repository';

describe('StudentRepository purge scan (FR-011)', () => {
  it('includes pending Firebase deletions in the due-account query', async () => {
    const cursor = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      toArray: jest.fn().mockResolvedValue([]),
    };
    const collection = { find: jest.fn().mockReturnValue(cursor) };
    const repository = new StudentRepository({ collection: jest.fn().mockReturnValue(collection) } as never);
    await (repository.dueForPurge as unknown as (...args: unknown[]) => Promise<unknown>)(
      new Date('2026-12-17T00:00:00.000Z'),
      100,
      undefined,
      undefined,
    );
    expect(collection.find).toHaveBeenCalledWith(
      {
        $or: [
          { status: 'pending_deletion', purgeAfter: { $lte: new Date('2026-12-17T00:00:00.000Z') } },
          { status: 'purged', firebaseDeletionPending: true },
        ],
      },
      { session: undefined },
    );
  });

  it('uses the stable purgeAfter/id cursor for the next page', async () => {
    const cursor = {
      sort: jest.fn().mockReturnThis(),
      limit: jest.fn().mockReturnThis(),
      toArray: jest.fn().mockResolvedValue([]),
    };
    const collection = { find: jest.fn().mockReturnValue(cursor) };
    const repository = new StudentRepository({ collection: jest.fn().mockReturnValue(collection) } as never);
    const purgeAfter = new Date('2026-12-16T00:00:00.000Z');
    const id = new ObjectId();
    await (repository.dueForPurge as unknown as (...args: unknown[]) => Promise<unknown>)(
      new Date('2026-12-17T00:00:00.000Z'),
      100,
      { purgeAfter, id: id as never },
      undefined,
    );
    expect(collection.find).toHaveBeenCalledWith(
      expect.objectContaining({
        $and: expect.arrayContaining([
          expect.objectContaining({
            $or: expect.arrayContaining([
              expect.objectContaining({ purgeAfter: { $gt: purgeAfter } }),
              expect.objectContaining({ purgeAfter, _id: { $gt: id } }),
            ]),
          }),
        ]),
      }),
      { session: undefined },
    );
  });
});
