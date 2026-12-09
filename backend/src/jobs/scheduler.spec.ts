import { Logger } from '@nestjs/common';
import { z } from 'zod';
import { openTestDatabase, type TestDatabase } from '../../test/support/mongo';
import { testConfig } from '../../test/support/test-config';
import { FixedClock } from '../core/clock/clock';
import { IstCalendar } from '../core/clock/ist-calendar';
import { defineJob } from './job-definition';
import { JobQueue } from './job-queue';
import type { JobDocument } from './job.types';
import { jobsMigration } from './migrations/0001-jobs';
import { RecurringScheduler, type RecurringSchedule } from './scheduler';

const definition = defineJob({ type: 'test.scheduled', payload: z.object({ value: z.string() }) });
const daily = {
  name: 'morning',
  kind: 'daily-ist',
  hour: 6,
  minute: 0,
  job: definition,
  payload: (day) => ({ value: day }),
} satisfies RecurringSchedule;
const interval = {
  name: 'poll',
  kind: 'interval',
  everyMs: 60_000,
  job: definition,
  payload: (slot) => ({ value: slot.toISOString() }),
} satisfies RecurringSchedule;

describe('recurring scheduler (foundation)', () => {
  const clock = new FixedClock('2026-12-08T00:29:59Z');
  const calendar = new IstCalendar();
  let database: TestDatabase;
  let queue: JobQueue;
  let scheduler: RecurringScheduler;
  const jobs = () => database.db.collection<JobDocument>('jobs');

  beforeAll(async () => {
    database = await openTestDatabase('scheduler');
    await jobsMigration.up(database.db);
    queue = new JobQueue(database.db, clock, testConfig());
  });

  beforeEach(async () => {
    clock.set('2026-12-08T00:29:59Z');
    scheduler = new RecurringScheduler(queue, clock, calendar);
    await jobs().deleteMany({});
  });

  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => database?.drop());

  it('enqueues the 06:00 IST job once at the exact boundary', async () => {
    scheduler.register(daily);
    await scheduler.tick();
    expect(await jobs().countDocuments()).toBe(0);
    clock.advance(1000);
    await scheduler.tick();
    expect(await jobs().findOne()).toMatchObject({
      dedupeKey: 'morning:2026-12-08',
      runAt: new Date('2026-12-08T00:30:00Z'),
      payload: { value: '2026-12-08' },
    });
    clock.advance(1000);
    await scheduler.tick();
    clock.set('2026-12-08T18:29:00Z');
    await scheduler.tick();
    expect(await jobs().countDocuments()).toBe(1);
  });

  it('uses the next IST day after midnight and waits for 06:00 again', async () => {
    scheduler.register(daily);
    clock.advance(1000);
    await scheduler.tick();
    clock.set('2026-12-08T18:30:00Z');
    await scheduler.tick();
    expect(await jobs().countDocuments()).toBe(1);
    clock.set('2026-12-09T00:30:00Z');
    await scheduler.tick();
    expect(await jobs().distinct('dedupeKey')).toEqual(['morning:2026-12-08', 'morning:2026-12-09']);
  });

  it('deduplicates when two schedulers enqueue the same occurrence concurrently', async () => {
    scheduler.register(daily);
    const other = new RecurringScheduler(new JobQueue(database.db, clock, testConfig()), clock, calendar);
    other.register(daily);
    clock.advance(1000);
    await Promise.all([scheduler.tick(), other.tick()]);
    expect(await jobs().countDocuments()).toBe(1);
  });

  it('creates one job for each visited interval slot', async () => {
    scheduler.register(interval);
    await scheduler.tick();
    await scheduler.tick();
    expect(await jobs().countDocuments()).toBe(1);
    clock.advance(1000);
    await scheduler.tick();
    const slots = [new Date('2026-12-08T00:29:00Z'), new Date('2026-12-08T00:30:00Z')];
    const stored = await jobs().find().sort({ runAt: 1 }).toArray();
    expect(stored.map(({ dedupeKey, runAt }) => ({ dedupeKey, runAt }))).toEqual(
      slots.map((runAt) => ({ dedupeKey: `poll:${runAt.getTime()}`, runAt })),
    );
  });

  it('rejects duplicate names and intervals below 60 seconds', () => {
    scheduler.register(daily);
    expect(() => scheduler.register({ ...interval, name: daily.name })).toThrow();
    expect(() => scheduler.register({ ...interval, everyMs: 59_999 })).toThrow();
  });

  it.each([
    { hour: 24, minute: 0 },
    { hour: -1, minute: 0 },
    { hour: 6.5, minute: 0 },
    { hour: 6, minute: 60 },
    { hour: 6, minute: -1 },
    { hour: 6, minute: 0.5 },
  ])('rejects daily schedules with an invalid hour or minute and stores nothing', async (time) => {
    expect(() => scheduler.register({ ...daily, ...time })).toThrow(RangeError);
    expect(() => scheduler.register(daily)).not.toThrow();
    clock.advance(1000);
    await scheduler.tick();
    expect(await jobs().countDocuments()).toBe(1);
  });

  it('accepts the first and last minute of the IST day', () => {
    expect(() => scheduler.register({ ...daily, name: 'midnight', hour: 0, minute: 0 })).not.toThrow();
    expect(() => scheduler.register({ ...daily, name: 'end-of-day', hour: 23, minute: 59 })).not.toThrow();
  });

  it('continues after an enqueue fails, and leaves missed days unscheduled', async () => {
    const warning = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
    jest.spyOn(queue, 'enqueue').mockRejectedValueOnce(new Error('private-scheduler-error'));
    scheduler.register({ ...daily, name: 'first' });
    scheduler.register(daily);
    clock.set('2026-12-12T00:30:00Z');
    await scheduler.tick(clock.now());
    expect(await jobs().distinct('dedupeKey')).toEqual(['morning:2026-12-12']);
    expect(warning).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warning.mock.calls)).not.toContain('private-scheduler-error');
  });
});
