import { Injectable, Logger } from '@nestjs/common';
import { z } from 'zod';
import { defineJob } from './job-definition';
import type { JobContext, JobHandler } from './job.types';

const payload = z.object({ note: z.string().max(100) });
export const diagnosticDefinition = defineJob({ type: 'system.diagnostic', payload });

@Injectable()
export class DiagnosticJob implements JobHandler<z.infer<typeof payload>> {
  readonly definition = diagnosticDefinition;
  private readonly logger = new Logger(DiagnosticJob.name);

  handle(_payload: z.infer<typeof payload>, { jobId }: JobContext): Promise<{ ok: true }> {
    this.logger.log({ message: 'diagnostic job ran', jobId });
    return Promise.resolve({ ok: true });
  }
}
