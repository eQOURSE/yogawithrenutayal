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
    expect(repository.dueForPurge).toHaveBeenCalledWith(new Date('2026-12-17T00:00:00.000Z'), 100);
    expect(queue.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      { accountId: id.toHexString() },
      { dedupeKey: `student.purge:${id.toHexString()}` },
    );
  });

  it('counts idempotent queue no-ops as not enqueued', async () => {
    const repository = { dueForPurge: jest.fn().mockResolvedValue([{ _id: new ObjectId() }]) };
    const queue = { enqueue: jest.fn().mockResolvedValue({ created: false }) };
    const job = new StudentPurgeDueJob(repository as never, queue as never, new FixedClock('2026-12-17'));
    await expect(job.handle({ day: '2026-12-17' })).resolves.toEqual({ day: '2026-12-17', enqueued: 0 });
    expect(queue.enqueue).toHaveBeenCalledTimes(1);
  });
});
