import { Logger } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ObjectId } from 'mongodb';
import { z } from 'zod';
import { openTestDatabase, type TestDatabase } from '../../test/support/mongo';
import { testConfig } from '../../test/support/test-config';
import { ApiModule } from '../api.module';
import { FixedClock } from '../core/clock/clock';
import { IstCalendar } from '../core/clock/ist-calendar';
import type { AppConfig } from '../core/config/config.schema';
import { APP_CONFIG } from '../core/config/config.tokens';
import { JobsModule } from '../jobs.module';
import { defineJob } from './job-definition';
import { JobQueue } from './job-queue';
import { JobRegistry } from './job-registry';
import { JobRunner } from './job-runner';
import type { JobContext, JobDocument } from './job.types';
import { jobsMigration } from './migrations/0001-jobs';
import { RecurringScheduler } from './scheduler';

const payload = z.object({ note: z.string() });
const definition = defineJob({ type: 'test.runner', payload, maxAttempts: 2 });
type Payload = z.infer<typeof payload>;

function deferred<T>() {
  let resolve: (value: T) => void = () => undefined;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

describe('job runner (foundation)', () => {
  const clock = new FixedClock('2026-12-08T00:00:00Z');
  let database: TestDatabase;
  let queue: JobQueue;
  const jobs = () => database.db.collection<JobDocument>('jobs');
  const find = (jobId: string) => jobs().findOne({ _id: new ObjectId(jobId) });
  const enqueue = (note = 'test') => queue.enqueue(definition, { note });
  const makeRunner = (
    handle: (payload: Payload, context: JobContext) => Promise<Record<string, unknown> | void>,
    overrides?: Partial<AppConfig>,
  ) => {
    const registry = new JobRegistry();
    registry.register({ definition, handle });
    const scheduler = new RecurringScheduler(queue, clock, new IstCalendar());
    return new JobRunner(queue, registry, scheduler, clock, testConfig(overrides));
  };

  beforeAll(async () => {
    database = await openTestDatabase('job_runner');
    await jobsMigration.up(database.db);
  });

  beforeEach(async () => {
    clock.set('2026-12-08T00:00:00Z');
    queue = new JobQueue(database.db, clock, testConfig());
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    await jobs().deleteMany({});
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => database?.drop());

  it('runs a registered handler and stores its result', async () => {
    const handle = jest.fn(() => Promise.resolve({ ok: true }));
    const runner = makeRunner(handle);
    const { jobId } = await enqueue();
    expect(await runner.tick()).toBe(1);
    await runner.drain();
    expect(handle).toHaveBeenCalledWith({ note: 'test' }, expect.objectContaining({ jobId, attempt: 1 }));
    expect(await find(jobId)).toMatchObject({ status: 'succeeded', result: { ok: true } });
  });

  it('retries only after backoff and goes dead on the last attempt', async () => {
    const handle = jest.fn(() => Promise.reject(new Error('sensitive failure')));
    const runner = makeRunner(handle);
    const { jobId } = await enqueue();
    expect(await runner.tick()).toBe(1);
    await runner.drain();
    expect(await find(jobId)).toMatchObject({ status: 'queued', attempts: 1 });
    clock.advance(29_999);
    expect(await runner.tick()).toBe(0);
    clock.advance(1);
    expect(await runner.tick()).toBe(1);
    await runner.drain();
    expect(await find(jobId)).toMatchObject({ status: 'dead', attempts: 2 });
    expect(handle).toHaveBeenCalledTimes(2);
  });

  it('marks invalid stored payloads dead without invoking the handler', async () => {
    const handle = jest.fn(() => Promise.resolve());
    const runner = makeRunner(handle);
    const { jobId } = await enqueue();
    await jobs().updateOne({ _id: new ObjectId(jobId) }, { $set: { payload: { note: 100 } } });
    expect(await runner.tick()).toBe(1);
    await runner.drain();
    expect(await find(jobId)).toMatchObject({
      status: 'dead',
      lastError: { name: 'PermanentJobError', message: expect.not.stringContaining('100') },
    });
    expect(handle).not.toHaveBeenCalled();
  });

  it('starts at most two jobs per tick with a concurrency of two', async () => {
    const pending = deferred<void>();
    const runner = makeRunner(() => pending.promise, { JOBS_CONCURRENCY: 2 });
    await Promise.all(['one', 'two', 'three', 'four', 'five'].map(enqueue));
    try {
      expect(await runner.tick()).toBe(2);
      expect(await runner.tick()).toBe(0);
      expect(await jobs().countDocuments({ status: 'running' })).toBe(2);
      expect(await jobs().countDocuments({ status: 'queued' })).toBe(3);
    } finally {
      pending.resolve();
      await runner.drain();
    }
  });

  it('keeps one idempotent effect and rejects stale writes after the same runner reclaims a job', async () => {
    const first = deferred<void>();
    const second = deferred<void>();
    const effects = new Set<string>();
    const runner = makeRunner(async (_payload, context) => {
      effects.add(context.jobId);
      await (context.attempt === 1 ? first.promise : second.promise);
      return { attempt: context.attempt };
    });
    const { jobId } = await enqueue();
    const staleCompletion = deferred<boolean>();
    const complete = queue.complete.bind(queue);
    jest.spyOn(queue, 'complete').mockImplementationOnce(async (...args) => {
      const result = await complete(...args);
      staleCompletion.resolve(result);
      return result;
    });
    try {
      expect(await runner.tick()).toBe(1);
      clock.advance(testConfig().JOBS_LEASE_MS);
      expect(await runner.tick()).toBe(1);
      first.resolve();
      expect(await staleCompletion.promise).toBe(false);
      expect(await find(jobId)).toMatchObject({ status: 'running', attempts: 2 });
    } finally {
      first.resolve();
      second.resolve();
      await runner.drain();
    }
    expect([...effects]).toEqual([jobId]);
    expect(await find(jobId)).toMatchObject({ status: 'succeeded', attempts: 2, result: { attempt: 2 } });
  });

  it('logs job metadata and omits payloads, results, and unknown error messages', async () => {
    const runner = makeRunner(({ note }) => {
      if (note === 'private-input-failure') return Promise.reject(new Error('private-unknown-error'));
      return Promise.resolve({ privateResult: 'private-result-value' });
    });
    const success = await enqueue('private-input-success');
    const failure = await enqueue('private-input-failure');
    expect(await runner.tick()).toBe(2);
    await runner.drain();
    const log = jest.mocked(Logger.prototype.log);
    for (const { jobId } of [success, failure]) {
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ jobId, type: definition.type, attempt: 1, durationMs: 0 }),
      );
    }
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/private-/);
  });

  it('logs the error name, not the message, when a tick fails, and keeps polling', async () => {
    const runner = makeRunner(() => Promise.resolve(), { JOBS_POLL_INTERVAL_MS: 100 });
    const error = new Error('private-connection-detail');
    error.name = 'MongoNetworkError';
    const reap = jest.spyOn(queue, 'reapExpiredLeases').mockRejectedValue(error);
    const log = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.useFakeTimers({ doNotFake: ['nextTick', 'setImmediate', 'queueMicrotask'] });
    try {
      runner.start();
      await jest.advanceTimersByTimeAsync(100);
      expect(log).toHaveBeenCalledWith(
        expect.objectContaining({ message: 'Job runner tick failed', errorName: 'MongoNetworkError' }),
      );
      for (const args of log.mock.calls) {
        expect(JSON.stringify(args)).not.toContain('private-connection-detail');
      }
      await jest.advanceTimersByTimeAsync(100);
      expect(reap).toHaveBeenCalledTimes(2);
    } finally {
      await runner.stop();
      jest.useRealTimers();
      jest.restoreAllMocks();
    }
  });

  it('waits for an in-flight job on stop, bounded by the grace period', async () => {
    const finish = deferred<void>();
    const runner = makeRunner(() => finish.promise);
    const { jobId } = await enqueue();
    expect(await runner.tick()).toBe(1);
    try {
      const stopped = jest.fn();
      const stopping = runner.stop().then(stopped);
      await new Promise<void>((resolve) => setImmediate(resolve));
      expect(stopped).not.toHaveBeenCalled();
      finish.resolve();
      await stopping;
      expect(await find(jobId)).toMatchObject({ status: 'succeeded' });
    } finally {
      finish.resolve();
      await runner.drain();
    }

    const held = deferred<void>();
    const shortGrace = makeRunner(() => held.promise, { JOBS_SHUTDOWN_GRACE_MS: 0 });
    const abandoned = await enqueue();
    expect(await shortGrace.tick()).toBe(1);
    try {
      await shortGrace.stop();
      expect(await find(abandoned.jobId)).toMatchObject({ status: 'running' });
    } finally {
      held.resolve();
      await shortGrace.drain();
    }
  });

  it('resolves when the current tick rejects during stop', async () => {
    const runner = makeRunner(() => Promise.resolve());
    jest.spyOn(queue, 'reapExpiredLeases').mockRejectedValue(new Error('tick failed'));
    const ticking = runner.tick();
    await expect(ticking).rejects.toThrow('tick failed');
    await expect(runner.stop()).resolves.toBeUndefined();
  });

  it('heartbeats in the background and stops renewing an abandoned job', async () => {
    const { jobId } = await enqueue();
    const claimed = await queue.claim('test-fixture', [definition.type]);
    jest.spyOn(queue, 'claim').mockResolvedValueOnce(claimed).mockResolvedValue(null);
    jest.spyOn(queue, 'reapExpiredLeases').mockResolvedValue(0);
    const heartbeat = jest.spyOn(queue, 'heartbeat').mockResolvedValue(true);
    const finish = deferred<void>();
    const runner = makeRunner(() => finish.promise, { JOBS_SHUTDOWN_GRACE_MS: 0 });
    jest.useFakeTimers();
    try {
      expect(await runner.tick()).toBe(1);
      const interval = testConfig().JOBS_LEASE_MS / 3;
      clock.advance(interval);
      await jest.advanceTimersByTimeAsync(interval - 1);
      expect(heartbeat).not.toHaveBeenCalled();
      await jest.advanceTimersByTimeAsync(1);
      expect(heartbeat).toHaveBeenCalledWith(jobId, expect.any(String));
      await runner.stop();
      await jest.advanceTimersByTimeAsync(interval);
      expect(heartbeat).toHaveBeenCalledTimes(1);
    } finally {
      finish.resolve();
      jest.useRealTimers();
      await runner.drain();
    }
    expect(await find(jobId)).toMatchObject({ status: 'running' });
  });
});

describe('jobs process wiring (foundation)', () => {
  afterEach(() => jest.restoreAllMocks());

  it('exposes the queue in the API without the runner', async () => {
    const app = await Test.createTestingModule({ imports: [ApiModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(testConfig())
      .compile();
    try {
      expect(app.get(JobQueue)).toBeInstanceOf(JobQueue);
      expect(() => app.get(JobRunner)).toThrow();
    } finally {
      await app.close();
    }
  });

  it.each([
    { APP_ENV: 'test', JOBS_AUTOSTART: false, diagnostic: true },
    { APP_ENV: 'prod', JOBS_AUTOSTART: true, diagnostic: false },
  ] as const)('configures the jobs process in $APP_ENV', async ({ diagnostic, ...overrides }) => {
    const app = await Test.createTestingModule({ imports: [JobsModule] })
      .overrideProvider(APP_CONFIG)
      .useValue(testConfig(overrides))
      .compile();
    const runner = app.get(JobRunner);
    const start = jest.spyOn(runner, 'start').mockImplementation(() => undefined);
    const stop = jest.spyOn(runner, 'stop');
    const log = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    try {
      await app.init();
      expect(start).toHaveBeenCalledTimes(Number(overrides.JOBS_AUTOSTART));
      const handler = app.get(JobRegistry).get('system.diagnostic');
      expect(Boolean(handler)).toBe(diagnostic);
      if (diagnostic) {
        const ctx = { jobId: 'job-id', attempt: 1, heartbeat: () => Promise.resolve() };
        expect(await handler?.handle({ note: 'private-note' }, ctx)).toEqual({ ok: true });
        expect(log).toHaveBeenCalledWith({ message: 'diagnostic job ran', jobId: 'job-id' });
        expect(JSON.stringify(log.mock.calls)).not.toContain('private-note');
      }
    } finally {
      await app.close();
    }
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
