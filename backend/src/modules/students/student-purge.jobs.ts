import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';
import { defineJob } from '../../jobs/job-definition';
import type { JobHandler } from '../../jobs/job.types';
import { JobQueue } from '../../jobs/job-queue';
import { StudentPurgeService } from './student-purge.service';
import { StudentRepository, type PurgeCursor } from './student.repository';

const purgePayload = z.object({ accountId: z.string().regex(/^[0-9a-fA-F]{24}$/) });
export const studentPurgeDefinition = defineJob({ type: 'student.purge', payload: purgePayload });

const duePayload = z.object({ day: z.string() });
export const studentPurgeDueDefinition = defineJob({ type: 'student.purge-due', payload: duePayload });

@Injectable()
export class StudentPurgeJob implements JobHandler<z.infer<typeof purgePayload>> {
  readonly definition = studentPurgeDefinition;

  constructor(private readonly purge: StudentPurgeService) {}

  async handle(payload: z.infer<typeof purgePayload>) {
    return this.purge.purge(payload.accountId);
  }
}

@Injectable()
export class StudentPurgeDueJob implements JobHandler<z.infer<typeof duePayload>> {
  readonly definition = studentPurgeDueDefinition;

  constructor(
    private readonly repository: StudentRepository,
    private readonly queue: JobQueue,
    private readonly clock: Clock,
  ) {}

  async handle(payload: z.infer<typeof duePayload>, context?: { heartbeat(): Promise<void> }) {
    const now = this.clock.now();
    let cursor: PurgeCursor | undefined;
    let enqueued = 0;
    for (;;) {
      const accounts = await this.repository.dueForPurge(now, 100, cursor);
      if (accounts.length === 0) break;
      for (const account of accounts) {
        const result = await this.queue.enqueue(
          studentPurgeDefinition,
          { accountId: account._id.toHexString() },
          { dedupeKey: `student.purge:${account._id.toHexString()}:${payload.day}` },
        );
        if (result.created) enqueued++;
      }
      if (accounts.length < 100) break;
      const last = accounts[accounts.length - 1]!;
      if (!last.purgeAfter) break;
      cursor = { purgeAfter: last.purgeAfter, id: last._id };
      await context?.heartbeat();
    }
    return { day: payload.day, enqueued };
  }
}
