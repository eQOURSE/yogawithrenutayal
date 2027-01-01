import type { ObjectId } from 'mongodb';
import type { ZodType } from 'zod';

export type JobStatus = 'queued' | 'running' | 'succeeded' | 'dead';

export interface JobDocument {
  _id: ObjectId;
  type: string;
  dedupeKey: string;
  payload: Record<string, unknown>;
  status: JobStatus;
  runAt: Date;
  attempts: number;
  maxAttempts: number;
  leaseOwner?: string;
  leaseExpiresAt?: Date;
  lastError?: { name: string; message: string; at: Date };
  result?: Record<string, unknown>;
  createdAt: Date;
  updatedAt: Date;
  completedAt?: Date;
}

export interface JobDefinition<P extends Record<string, unknown>> {
  readonly type: string;
  readonly payload: ZodType<P>;
  readonly maxAttempts: number;
}

export interface JobContext {
  jobId: string;
  attempt: number;
  heartbeat(): Promise<void>;
}

export interface JobHandler<P extends Record<string, unknown>> {
  definition: JobDefinition<P>;
  handle(payload: P, ctx: JobContext): Promise<Record<string, unknown> | void>;
}
