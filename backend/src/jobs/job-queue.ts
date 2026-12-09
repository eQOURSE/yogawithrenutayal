import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, ObjectId, type ClientSession, type Db } from 'mongodb';
import { Clock } from '../core/clock/clock';
import type { AppConfig } from '../core/config/config.schema';
import { APP_CONFIG } from '../core/config/config.tokens';
import { BaseRepository, parseObjectId } from '../core/database/base-repository';
import { MONGO_DB } from '../core/database/mongo.tokens';
import { AppError } from '../core/errors/app-error';
import { LeaseLostError, PermanentJobError, RetryableJobError } from './job-errors';
import type { JobDefinition, JobDocument } from './job.types';

const DUPLICATE_KEY = 11000;
const UNSET_LEASE = { leaseOwner: '', leaseExpiresAt: '' } as const;

export function backoff(attempts: number, baseMs: number, maxMs: number): number {
  return Math.min(baseMs * 2 ** (attempts - 1), maxMs);
}

function describeError(error: unknown, at: Date): NonNullable<JobDocument['lastError']> {
  const known =
    error instanceof PermanentJobError ||
    error instanceof RetryableJobError ||
    error instanceof LeaseLostError;
  return {
    name: error instanceof Error ? error.name.slice(0, 50) : 'Error',
    message: known ? error.message.slice(0, 200) : 'Unhandled error',
    at,
  };
}

function ownedJob(_id: ObjectId, leaseOwner: string) {
  return { _id, status: 'running' as const, leaseOwner };
}

@Injectable()
export class JobQueue extends BaseRepository<JobDocument> {
  constructor(
    @Inject(MONGO_DB) db: Db,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {
    super(db, 'jobs');
  }

  async enqueue(
    def: JobDefinition<Record<string, unknown>>,
    input: unknown,
    options: { dedupeKey?: string; runAt?: Date; session?: ClientSession } = {},
  ): Promise<{ jobId: string; created: boolean }> {
    let payload: Record<string, unknown>;
    try {
      payload = def.payload.parse(input);
    } catch {
      throw new AppError('JOB_PAYLOAD_INVALID', 'Invalid job payload', 500);
    }

    const _id = new ObjectId();
    const now = this.clock.now();
    const { dedupeKey = `${def.type}:${_id.toHexString()}`, runAt = now, session } = options;
    const insert: JobDocument = {
      _id,
      type: def.type,
      dedupeKey,
      payload,
      status: 'queued',
      runAt,
      attempts: 0,
      maxAttempts: def.maxAttempts,
      createdAt: now,
      updatedAt: now,
    };
    try {
      const result = await this.collection.updateOne(
        { dedupeKey },
        { $setOnInsert: insert },
        { upsert: true, ...this.opts(session) },
      );
      if (result.upsertedCount === 1) return { jobId: _id.toHexString(), created: true };
    } catch (error) {
      if (session?.inTransaction() || !(error instanceof MongoServerError) || error.code !== DUPLICATE_KEY) {
        throw error;
      }
    }

    const existing = await this.collection.findOne({ dedupeKey }, this.opts(session));
    if (!existing) throw new Error('Deduplicated job could not be read');
    return { jobId: existing._id.toHexString(), created: false };
  }

  claim(workerId: string, types: string[]): Promise<JobDocument | null> {
    const now = this.clock.now();
    return this.collection.findOneAndUpdate(
      { status: 'queued', runAt: { $lte: now }, type: { $in: types } },
      {
        $set: {
          status: 'running',
          leaseOwner: workerId,
          leaseExpiresAt: this.expiresAt(now),
          updatedAt: now,
        },
        $inc: { attempts: 1 },
      },
      { sort: { runAt: 1, _id: 1 }, returnDocument: 'after' },
    );
  }

  async heartbeat(jobId: string, workerId: string): Promise<boolean> {
    const _id = parseObjectId(jobId);
    if (!_id) return false;
    const now = this.clock.now();
    const write = await this.collection.updateOne(ownedJob(_id, workerId), {
      $set: { leaseExpiresAt: this.expiresAt(now), updatedAt: now },
    });
    return write.matchedCount === 1;
  }

  async complete(jobId: string, workerId: string, result?: Record<string, unknown>): Promise<boolean> {
    const _id = parseObjectId(jobId);
    if (!_id) return false;
    const now = this.clock.now();
    const write = await this.collection.updateOne(ownedJob(_id, workerId), {
      $set: { status: 'succeeded', completedAt: now, updatedAt: now, ...(result && { result }) },
      $unset: UNSET_LEASE,
    });
    return write.matchedCount === 1;
  }

  async fail(jobId: string, workerId: string, error: unknown): Promise<'retry' | 'dead' | 'lease-lost'> {
    const _id = parseObjectId(jobId);
    if (!_id) return 'lease-lost';
    const filter = ownedJob(_id, workerId);
    const job = await this.collection.findOne(filter, { projection: { attempts: 1, maxAttempts: 1 } });
    if (!job) return 'lease-lost';
    const now = this.clock.now();
    const dead = error instanceof PermanentJobError || job.attempts >= job.maxAttempts;
    const delay = backoff(job.attempts, this.config.JOBS_BACKOFF_BASE_MS, this.config.JOBS_BACKOFF_MAX_MS);
    const outcome = dead
      ? ({ status: 'dead', completedAt: now } as const)
      : ({ status: 'queued', runAt: new Date(now.getTime() + delay) } as const);
    const write = await this.collection.updateOne(filter, {
      $set: { ...outcome, lastError: describeError(error, now), updatedAt: now },
      $unset: UNSET_LEASE,
    });
    if (!write.matchedCount) return 'lease-lost';
    return dead ? 'dead' : 'retry';
  }

  async reapExpiredLeases(): Promise<number> {
    const now = this.clock.now();
    const expired = { status: 'running' as const, leaseExpiresAt: { $lte: now } };
    const dead = await this.collection.updateMany(
      { ...expired, $expr: { $gte: ['$attempts', '$maxAttempts'] } },
      {
        $set: {
          status: 'dead',
          lastError: { name: 'LeaseExpired', message: 'Job lease expired', at: now },
          completedAt: now,
          updatedAt: now,
        },
        $unset: UNSET_LEASE,
      },
    );
    const retry = await this.collection.updateMany(
      { ...expired, $expr: { $lt: ['$attempts', '$maxAttempts'] } },
      {
        $set: { status: 'queued', runAt: now, updatedAt: now },
        $unset: UNSET_LEASE,
      },
    );
    return dead.modifiedCount + retry.modifiedCount;
  }

  private expiresAt(now: Date): Date {
    return new Date(now.getTime() + this.config.JOBS_LEASE_MS);
  }
}
