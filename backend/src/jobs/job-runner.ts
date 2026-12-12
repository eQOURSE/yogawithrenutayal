import { randomUUID } from 'node:crypto';
import { hostname } from 'node:os';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Clock } from '../core/clock/clock';
import type { AppConfig } from '../core/config/config.schema';
import { APP_CONFIG } from '../core/config/config.tokens';
import { LeaseLostError, PermanentJobError } from './job-errors';
import { JobQueue } from './job-queue';
import { JobRegistry } from './job-registry';
import type { JobContext, JobDocument } from './job.types';
import { RecurringScheduler } from './scheduler';

@Injectable()
export class JobRunner {
  private readonly workerId = `${hostname()}:${process.pid}:${randomUUID().slice(0, 8)}`;
  private readonly logger = new Logger(JobRunner.name);
  private readonly inFlight = new Map<Promise<void>, AbortController>();
  private pollTimer?: NodeJS.Timeout;
  private claimSequence = 0;
  private polling = false;
  private ticking = false;
  private stopping = false;
  private currentTick?: Promise<number>;

  constructor(
    private readonly queue: JobQueue,
    private readonly registry: JobRegistry,
    private readonly scheduler: RecurringScheduler,
    private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async tick(): Promise<number> {
    if (this.ticking || this.stopping) return 0;
    this.currentTick = this.runTick();
    try {
      return await this.currentTick;
    } finally {
      this.currentTick = undefined;
    }
  }

  private async runTick(): Promise<number> {
    this.ticking = true;
    try {
      await this.queue.reapExpiredLeases();
      if (!this.stopping) await this.scheduler.tick();
      let started = 0;
      const types = this.registry.types();
      const available = this.config.JOBS_CONCURRENCY - this.inFlight.size;
      while (!this.stopping && types.length > 0 && started < available) {
        // Ownership must distinguish two attempts even if the same runner claims both.
        const owner = `${this.workerId}:${++this.claimSequence}`;
        const job = await this.queue.claim(owner, types);
        if (!job || this.stopping) break;
        this.startJob(job, owner);
        started++;
      }
      return started;
    } finally {
      this.ticking = false;
    }
  }

  start(): void {
    if (this.polling) return;
    this.polling = true;
    this.stopping = false;
    this.schedulePoll();
  }

  async stop(): Promise<void> {
    this.stopping = true;
    this.polling = false;
    clearTimeout(this.pollTimer);
    if (this.currentTick) {
      let timer: NodeJS.Timeout | undefined;
      try {
        await Promise.race([
          this.currentTick.catch(() => undefined),
          new Promise<void>((resolve) => {
            timer = setTimeout(resolve, this.config.JOBS_SHUTDOWN_GRACE_MS);
          }),
        ]);
      } finally {
        clearTimeout(timer);
      }
    }
    if (!this.inFlight.size) return;

    if (this.config.JOBS_SHUTDOWN_GRACE_MS > 0) {
      let timer: NodeJS.Timeout | undefined;
      const grace = new Promise<void>((resolve) => {
        timer = setTimeout(resolve, this.config.JOBS_SHUTDOWN_GRACE_MS);
      });
      try {
        await Promise.race([this.drain(), grace]);
      } finally {
        clearTimeout(timer);
      }
    }
    for (const run of this.inFlight.values()) run.abort();
  }

  async drain(): Promise<void> {
    while (this.inFlight.size) await Promise.all(this.inFlight.keys());
  }

  private schedulePoll(): void {
    this.pollTimer = setTimeout(() => {
      void this.tick()
        .catch((error: unknown) =>
          this.logger.error({
            message: 'Job runner tick failed',
            errorName: error instanceof Error ? error.name.slice(0, 50) : 'UnknownError',
          }),
        )
        .finally(() => {
          if (this.polling) this.schedulePoll();
        });
    }, this.config.JOBS_POLL_INTERVAL_MS);
  }

  private startJob(job: JobDocument, owner: string): void {
    const run = new AbortController();
    const task = this.runJob(job, owner, run.signal)
      .catch(() =>
        this.logger.error({
          message: 'Job runner could not persist outcome',
          jobId: job._id.toHexString(),
          type: job.type,
          attempt: job.attempts,
        }),
      )
      .finally(() => {
        this.inFlight.delete(task);
      });
    this.inFlight.set(task, run);
  }

  private async runJob(job: JobDocument, owner: string, signal: AbortSignal): Promise<void> {
    const jobId = job._id.toHexString();
    const start = this.clock.now().getTime();
    const heartbeat = async () => {
      if (signal.aborted || !(await this.queue.heartbeat(jobId, owner))) throw new LeaseLostError();
    };
    let renewing = false;
    const timer = setInterval(() => {
      if (renewing) return;
      renewing = true;
      void heartbeat()
        .catch((error: unknown) => {
          if (error instanceof LeaseLostError) stopHeartbeat();
          else this.logger.error({ message: 'Job heartbeat failed', jobId, type: job.type });
        })
        .finally(() => {
          renewing = false;
        });
    }, this.config.JOBS_LEASE_MS / 3).unref();
    const stopHeartbeat = () => clearInterval(timer);
    signal.addEventListener('abort', stopHeartbeat, { once: true });

    const execution = await this.handle(job, { jobId, attempt: job.attempts, heartbeat })
      .then(
        (result) => ({ ok: true as const, result }),
        (error: unknown) => ({ ok: false as const, error }),
      )
      .finally(() => {
        stopHeartbeat();
        signal.removeEventListener('abort', stopHeartbeat);
      });

    let outcome;
    if (signal.aborted) {
      outcome = 'abandoned';
    } else if (execution.ok) {
      const completed = await this.queue.complete(jobId, owner, execution.result ?? undefined);
      outcome = completed ? 'succeeded' : 'lease-lost';
    } else {
      outcome = await this.queue.fail(jobId, owner, execution.error);
    }
    this.logger.log({
      jobId,
      type: job.type,
      attempt: job.attempts,
      outcome,
      durationMs: Math.max(0, this.clock.now().getTime() - start),
    });
  }

  private async handle(job: JobDocument, context: JobContext): Promise<Record<string, unknown> | void> {
    const handler = this.registry.get(job.type);
    if (!handler) throw new PermanentJobError('JOB_HANDLER_MISSING', 'Job handler missing');
    let payload: Record<string, unknown>;
    try {
      payload = handler.definition.payload.parse(job.payload);
    } catch {
      throw new PermanentJobError('JOB_PAYLOAD_INVALID', 'Invalid stored job payload');
    }
    return handler.handle(payload, context);
  }
}
