import { Injectable, Logger } from '@nestjs/common';
import { Clock } from '../core/clock/clock';
import { IstCalendar, type IstDay } from '../core/clock/ist-calendar';
import { JobQueue } from './job-queue';
import type { JobDefinition } from './job.types';

interface Schedule {
  name: string;
  job: JobDefinition<Record<string, unknown>>;
}

export type RecurringSchedule = Schedule &
  (
    | { kind: 'daily-ist'; hour: number; minute: number; payload: (day: IstDay) => object }
    | { kind: 'interval'; everyMs: number; payload: (slotStart: Date) => object }
  );

@Injectable()
export class RecurringScheduler {
  private readonly logger = new Logger(RecurringScheduler.name);
  private readonly schedules = new Map<string, RecurringSchedule>();

  constructor(
    private readonly queue: JobQueue,
    private readonly clock: Clock,
    private readonly calendar: IstCalendar,
  ) {}

  register(schedule: RecurringSchedule): void {
    if (schedule.kind === 'daily-ist') {
      if (!Number.isInteger(schedule.hour) || schedule.hour < 0 || schedule.hour > 23) {
        throw new RangeError('Daily schedule hour must be an integer from 0 to 23');
      }
      if (!Number.isInteger(schedule.minute) || schedule.minute < 0 || schedule.minute > 59) {
        throw new RangeError('Daily schedule minute must be an integer from 0 to 59');
      }
    }
    if (schedule.kind === 'interval' && (!Number.isFinite(schedule.everyMs) || schedule.everyMs < 60_000)) {
      throw new RangeError('Schedule interval must be at least 60000 ms');
    }
    if (this.schedules.has(schedule.name)) throw new Error(`Schedule already registered: ${schedule.name}`);
    this.schedules.set(schedule.name, schedule);
  }

  async tick(now = this.clock.now()): Promise<void> {
    const day = this.calendar.istDayOf(now);
    const nowMs = now.getTime();
    for (const schedule of this.schedules.values()) {
      const { job, name } = schedule;
      try {
        if (schedule.kind === 'daily-ist') {
          const runAt = this.calendar.atIstTime(day, schedule.hour, schedule.minute);
          if (nowMs >= runAt.getTime()) {
            await this.queue.enqueue(job, schedule.payload(day), { dedupeKey: `${name}:${day}`, runAt });
          }
        } else {
          const slot = Math.floor(nowMs / schedule.everyMs) * schedule.everyMs;
          await this.queue.enqueue(job, schedule.payload(new Date(slot)), {
            dedupeKey: `${name}:${slot}`,
            runAt: new Date(slot),
          });
        }
      } catch {
        this.logger.error({ message: 'Scheduled job enqueue failed', schedule: name });
      }
    }
  }
}
