import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { openTestDatabase, type TestDatabase } from '../../test/support/mongo';
import { testConfig } from '../../test/support/test-config';
import { FixedClock } from '../core/clock/clock';
import { TransactionRunner } from '../core/database/transaction-runner';
import { defineJob } from './job-definition';
import { PermanentJobError, RetryableJobError } from './job-errors';
import { backoff, JobQueue } from './job-queue';
import type { JobDocument } from './job.types';
import { jobsMigration } from './migrations/0001-jobs';

const config = testConfig();
const payload = z.object({ note: z.string().max(20) });
const definition = defineJob({ type: 'test.example', payload });
const singleAttempt = defineJob({ type: 'test.single-attempt', payload, maxAttempts: 1 });
const types = [definition.type, singleAttempt.type];

describe('job queue (foundation)', () => {
  const clock = new FixedClock('2026-12-08T00:00:00Z');
  let database: TestDatabase;
  let queue: JobQueue;
  const jobs = () => database.db.collection<JobDocument>('jobs');
  const find = (jobId: string) => jobs().findOne({ _id: new ObjectId(jobId) });

  beforeAll(async () => {
    database = await openTestDatabase('job_queue');
    await jobsMigration.up(database.db);
    queue = new JobQueue(database.db, clock, config);
  });

  beforeEach(async () => {
    clock.set('2026-12-08T00:00:00Z');
    await jobs().deleteMany({});
  });

  afterAll(async () => database?.drop());

  it('stores a queued job with defaults', async () => {
    const { jobId, created } = await queue.enqueue(definition, { note: 'hello' });
    expect(created).toBe(true);
    expect(await find(jobId)).toMatchObject({
      type: definition.type,
      dedupeKey: expect.stringMatching(/^test\.example:[\da-f]{24}$/),
      payload: { note: 'hello' },
      status: 'queued',
      attempts: 0,
      maxAttempts: 5,
      runAt: clock.now(),
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
  });

  it('rejects invalid payloads without including their values in the error', async () => {
    const note = 'sensitive-value-that-exceeds-limit';
    await expect(queue.enqueue(definition, { note })).rejects.toMatchObject({
      code: 'JOB_PAYLOAD_INVALID',
      status: 500,
      message: expect.not.stringContaining(note),
    });
    expect(await jobs().countDocuments()).toBe(0);
  });

  it('returns an existing job without overwriting it', async () => {
    const first = await queue.enqueue(definition, { note: 'first' }, { dedupeKey: 'shared' });
    const stored = await find(first.jobId);
    const second = await queue.enqueue(definition, { note: 'second' }, { dedupeKey: 'shared' });
    expect(second).toEqual({ jobId: first.jobId, created: false });
    expect(await jobs().countDocuments()).toBe(1);
    expect(await find(first.jobId)).toEqual(stored);
  });

  it('deduplicates ten concurrent enqueues', async () => {
    const enqueues = Array.from({ length: 10 }, (_, index) =>
      queue.enqueue(definition, { note: String(index) }, { dedupeKey: 'shared' }),
    );
    const results = await Promise.all(enqueues);
    expect(results.filter((result) => result.created)).toHaveLength(1);
    expect(new Set(results.map((result) => result.jobId)).size).toBe(1);
    expect(await jobs().countDocuments()).toBe(1);
  });

  it('rolls back a job enqueued inside an aborted transaction', async () => {
    const transaction = new TransactionRunner(database.client);
    await expect(
      transaction.run(async (session) => {
        await queue.enqueue(definition, { note: 'rollback' }, { session });
        throw new Error('abort transaction');
      }),
    ).rejects.toThrow('abort transaction');
    expect(await jobs().countDocuments()).toBe(0);
  });

  it('claims the earliest due job and ignores future or unregistered work', async () => {
    const now = clock.now().getTime();
    await queue.enqueue(definition, { note: 'future' }, { runAt: new Date(now + 1) });
    await queue.enqueue(singleAttempt, { note: 'unregistered' }, { runAt: new Date(now - 100) });
    const later = await queue.enqueue(definition, { note: 'later' }, { runAt: new Date(now - 1) });
    const earlier = await queue.enqueue(definition, { note: 'earlier' }, { runAt: new Date(now - 2) });
    const first = await queue.claim('worker', [definition.type]);
    expect(first?._id.toHexString()).toBe(earlier.jobId);
    expect((await queue.claim('worker', [definition.type]))?._id.toHexString()).toBe(later.jobId);
    expect(await queue.claim('worker', [definition.type])).toBeNull();
  });

  it('allows only one worker to claim a job', async () => {
    const { jobId } = await queue.enqueue(definition, { note: 'once' });
    const other = new JobQueue(database.db, clock, config);
    const claims = await Promise.all([queue.claim('first', types), other.claim('second', types)]);
    const winner = claims.find((claim) => claim !== null);
    expect(claims.filter(Boolean)).toHaveLength(1);
    expect(winner?._id.toHexString()).toBe(jobId);
    expect(winner?.attempts).toBe(1);
  });

  it('rejects heartbeat, completion and failure from a non-owner', async () => {
    const { jobId } = await queue.enqueue(definition, { note: 'owned' });
    const claimed = await queue.claim('owner', types);
    clock.advance(1000);
    expect(await queue.heartbeat(jobId, 'other')).toBe(false);
    expect(await queue.complete(jobId, 'other')).toBe(false);
    expect(await queue.fail(jobId, 'other', new Error('ignored'))).toBe('lease-lost');
    expect(await find(jobId)).toEqual(claimed);
    expect(await queue.heartbeat(jobId, 'owner')).toBe(true);
    expect(await find(jobId)).toMatchObject({
      leaseExpiresAt: new Date(clock.now().getTime() + config.JOBS_LEASE_MS),
    });
  });

  it('retries with backoff, a safe last error and no lease', async () => {
    const { jobId } = await queue.enqueue(definition, { note: 'retry' });
    await queue.claim('worker', types);
    const error = new RetryableJobError('TEMPORARY', 'x'.repeat(201));
    expect(await queue.fail(jobId, 'worker', error)).toBe('retry');
    const job = await find(jobId);
    expect(job).toMatchObject({
      status: 'queued',
      runAt: new Date(clock.now().getTime() + 30_000),
      lastError: { name: 'RetryableJobError', message: 'x'.repeat(200), at: clock.now() },
    });
    expect(job?.leaseOwner).toBeUndefined();
    expect(job?.leaseExpiresAt).toBeUndefined();
  });

  it('marks exhausted and permanently failed jobs dead', async () => {
    const exhausted = await queue.enqueue(singleAttempt, { note: 'exhausted' });
    await queue.claim('worker', [singleAttempt.type]);
    expect(await queue.fail(exhausted.jobId, 'worker', new Error('unknown'))).toBe('dead');
    const permanent = await queue.enqueue(definition, { note: 'permanent' });
    await queue.claim('worker', [definition.type]);
    expect(await queue.fail(permanent.jobId, 'worker', new PermanentJobError('INVALID', 'invalid'))).toBe(
      'dead',
    );
    for (const { jobId } of [exhausted, permanent]) {
      expect(await find(jobId)).toMatchObject({ status: 'dead', completedAt: clock.now(), attempts: 1 });
    }
  });

  it('stores neither an unknown error message nor a stack', async () => {
    const { jobId } = await queue.enqueue(definition, { note: 'unknown' });
    await queue.claim('worker', types);
    const error = new Error('sensitive value');
    error.name = 'X'.repeat(60);
    await queue.fail(jobId, 'worker', error);
    expect((await find(jobId))?.lastError).toEqual({
      name: 'X'.repeat(50),
      message: 'Unhandled error',
      at: clock.now(),
    });
  });

  it('reaps expired leases and preserves live leases', async () => {
    const retry = await queue.enqueue(definition, { note: 'retry' });
    const dead = await queue.enqueue(singleAttempt, { note: 'dead' });
    await queue.claim('worker', [definition.type]);
    await queue.claim('worker', [singleAttempt.type]);
    clock.advance(config.JOBS_LEASE_MS - 1);
    const live = await queue.enqueue(definition, { note: 'live' });
    const liveClaim = await queue.claim('worker', [definition.type]);
    clock.advance(1);
    expect(await queue.reapExpiredLeases()).toBe(2);
    expect(await queue.reapExpiredLeases()).toBe(0);
    expect(await find(dead.jobId)).toMatchObject({
      status: 'dead',
      completedAt: clock.now(),
      lastError: { name: 'LeaseExpired' },
    });
    expect(await find(retry.jobId)).toMatchObject({ status: 'queued', runAt: clock.now() });
    expect((await queue.claim('next-worker', [definition.type]))?._id.toHexString()).toBe(retry.jobId);
    expect(await find(live.jobId)).toEqual(liveClaim);
  });

  it('doubles the backoff and caps it at the configured max', () => {
    const { JOBS_BACKOFF_BASE_MS: base, JOBS_BACKOFF_MAX_MS: max } = config;
    expect([1, 2, 3, 10_000].map((attempt) => backoff(attempt, base, max))).toEqual([
      30_000, 60_000, 120_000, 3_600_000,
    ]);
  });
});
