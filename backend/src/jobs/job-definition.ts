import type { z } from 'zod';
import type { JobDefinition } from './job.types';

const JOB_TYPE = /^[a-z]+(\.[a-z-]+)+$/;

export function defineJob<P extends Record<string, unknown>>(def: {
  type: string;
  payload: z.ZodType<P>;
  maxAttempts?: number;
}): JobDefinition<P> {
  const { type, payload, maxAttempts = 5 } = def;
  if (!JOB_TYPE.test(type)) throw new Error('Invalid job type');
  if (!Number.isInteger(maxAttempts) || maxAttempts < 1 || maxAttempts > 20) {
    throw new RangeError('Job maxAttempts must be an integer from 1 to 20');
  }
  return { type, payload, maxAttempts };
}
