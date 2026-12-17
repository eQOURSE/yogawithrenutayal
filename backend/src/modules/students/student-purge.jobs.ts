import { Injectable } from '@nestjs/common';
import { z } from 'zod';
import { Clock } from '../../core/clock/clock';
import { defineJob } from '../../jobs/job-definition';
import type { JobHandler } from '../../jobs/job.types';
import { JobQueue } from '../../jobs/job-queue';
import { StudentPurgeService } from './student-purge.service';
import { StudentRepository } from './student.repository';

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

  async handle(payload: z.infer<typeof duePayload>) {
    const accounts = await this.repository.dueForPurge(this.clock.now(), 100);
    let enqueued = 0;
    for (const account of accounts) {
      const result = await this.queue.enqueue(
        studentPurgeDefinition,
        { accountId: account._id.toHexString() },
        { dedupeKey: `student.purge:${account._id.toHexString()}` },
      );
      if (result.created) enqueued++;
    }
    return { day: payload.day, enqueued };
  }
}
