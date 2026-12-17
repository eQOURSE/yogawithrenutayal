import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { StudentPurgeDueJob } from './student-purge.jobs';

describe('StudentPurgeDueJob (FR-011)', () => {
  it('queues due accounts with stable dedupe keys and uses the injected clock', async () => {
    const id = new ObjectId();
    const repository = { dueForPurge: jest.fn().mockResolvedValue([{ _id: id }]) };
    const queue = { enqueue: jest.fn().mockResolvedValue({ created: true }) };
    const job = new StudentPurgeDueJob(
      repository as never,
      queue as never,
      new FixedClock('2026-12-17T00:00:00.000Z'),
    );
    await expect(job.handle({ day: '2026-12-17' })).resolves.toEqual({ day: '2026-12-17', enqueued: 1 });
    expect(repository.dueForPurge).toHaveBeenCalledWith(new Date('2026-12-17T00:00:00.000Z'), 100, undefined);
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      { accountId: id.toHexString() },
      { dedupeKey: `student.purge:${id.toHexString()}:2026-12-17` },
    );
  });

  it('counts idempotent queue no-ops as not enqueued', async () => {
    const repository = { dueForPurge: jest.fn().mockResolvedValue([{ _id: new ObjectId() }]) };
    const queue = { enqueue: jest.fn().mockResolvedValue({ created: false }) };
    const job = new StudentPurgeDueJob(repository as never, queue as never, new FixedClock('2026-12-17'));
    await expect(job.handle({ day: '2026-12-17' })).resolves.toEqual({ day: '2026-12-17', enqueued: 0 });
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });

  it('returns zero when the daily scan has no due accounts', async () => {
    const repository = { dueForPurge: jest.fn().mockResolvedValue([]) };
    const queue = { enqueue: jest.fn() };
    const job = new StudentPurgeDueJob(repository as never, queue as never, new FixedClock('2026-12-17'));
    await expect(job.handle({ day: '2026-12-17' })).resolves.toEqual({ day: '2026-12-17', enqueued: 0 });
  });

  it('stops safely when a full page contains a legacy pending record without purgeAfter', async () => {
    const accounts = Array.from({ length: 100 }, () => ({ _id: new ObjectId() }));
    const repository = { dueForPurge: jest.fn().mockResolvedValue(accounts) };
    const queue = { enqueue: jest.fn().mockResolvedValue({ created: true }) };
    const heartbeat = jest.fn().mockResolvedValue(undefined);
    const job = new StudentPurgeDueJob(repository as never, queue as never, new FixedClock('2026-12-17'));
    await expect(
      (job.handle as unknown as (payload: { day: string }, ctx: unknown) => Promise<unknown>).call(
        job,
        { day: '2026-12-17' },
        { heartbeat },
      ),
    ).resolves.toEqual({ day: '2026-12-17', enqueued: 100 });
    expect(heartbeat).not.toHaveBeenCalled();
  });

  it('FR-011 scans every batch, heartbeats between pages, and retries pending Firebase deletion', async () => {
    const accounts = Array.from({ length: 250 }, () => ({
      _id: new ObjectId(),
      status: 'pending_deletion' as const,
      purgeAfter: new Date('2026-12-16T00:00:00.000Z'),
    }));
    let callCount = 0;
    const repository = {
      dueForPurge: jest.fn((_now: Date, limit: number) => {
        const page = callCount++;
        return Promise.resolve(accounts.slice(page * limit, (page + 1) * limit));
      }),
    };
    const queue = { enqueue: jest.fn().mockResolvedValue({ created: true }) };
    const heartbeat = jest.fn().mockResolvedValue(undefined);
    const job = new StudentPurgeDueJob(
      repository as never,
      queue as never,
      new FixedClock('2026-12-17T00:00:00.000Z'),
    );
    await expect(
      (job.handle as unknown as (payload: { day: string }, ctx: unknown) => Promise<unknown>).call(
        job,
        { day: '2026-12-17' },
        { heartbeat },
      ),
    ).resolves.toEqual({
      day: '2026-12-17',
      enqueued: 250,
    });
    expect(repository.dueForPurge).toHaveBeenCalledTimes(3);
    expect(heartbeat).toHaveBeenCalledTimes(2);
    expect(queue.enqueue).toHaveBeenCalledTimes(250);
  });
});
