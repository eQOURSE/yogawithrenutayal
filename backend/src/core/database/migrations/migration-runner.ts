import { randomUUID } from 'node:crypto';
import { Db, MongoServerError } from 'mongodb';

/**
 * A versioned, reversible schema change (collections, validators, indexes). Index
 * builds cannot run inside multi-document transactions, so migrations run one at a
 * time without a transaction and must be safe to re-run after a partial failure.
 */
export interface Migration {
  /** Four-digit, strictly increasing, e.g. "0001". */
  version: string;
  name: string;
  up(db: Db): Promise<void>;
  down(db: Db): Promise<void>;
}

export interface MigrationStatus {
  version: string;
  name: string;
  applied: boolean;
}

interface AppliedMigration {
  _id: string;
  name: string;
  appliedAt: Date;
}

interface MigrationLock {
  _id: 'lock';
  owner: string;
  expiresAt: Date;
}

export class MigrationLockedError extends Error {
  constructor() {
    super('Another migration run holds the lock');
    this.name = 'MigrationLockedError';
  }
}

const LOCK_TTL_MS = 10 * 60 * 1000;
const VERSION = /^\d{4}$/;
const DUPLICATE_KEY = 11000;

export class MigrationRunner {
  private readonly owner = randomUUID();
  private readonly applied;
  private readonly locks;

  constructor(
    private readonly db: Db,
    private readonly migrations: readonly Migration[],
    private readonly now: () => Date,
  ) {
    migrations.forEach((m, i) => {
      const previous = migrations[i - 1];
      if (!VERSION.test(m.version) || (previous && m.version <= previous.version)) {
        throw new Error(
          `Migration versions must be four digits in strictly increasing order (at ${m.version})`,
        );
      }
    });
    this.applied = db.collection<AppliedMigration>('_migrations');
    this.locks = db.collection<MigrationLock>('_migrations_lock');
  }

  async status(): Promise<MigrationStatus[]> {
    const applied = await this.appliedVersions();
    return this.migrations.map((m) => ({
      version: m.version,
      name: m.name,
      applied: applied.has(m.version),
    }));
  }

  /** Applies every pending migration in order. Returns the versions applied. */
  async up(): Promise<string[]> {
    return this.withLock(async () => {
      const applied = await this.appliedVersions();
      const done: string[] = [];
      for (const migration of this.migrations) {
        if (applied.has(migration.version)) continue;
        await migration.up(this.db);
        await this.applied.insertOne({ _id: migration.version, name: migration.name, appliedAt: this.now() });
        done.push(migration.version);
      }
      return done;
    });
  }

  /** Reverts the most recent `steps` applied migrations. Returns the versions reverted. */
  async down(steps = 1): Promise<string[]> {
    if (!Number.isInteger(steps) || steps < 1) throw new RangeError('steps must be a positive integer');
    return this.withLock(async () => {
      const latest = await this.applied.find().sort({ _id: -1 }).limit(steps).toArray();
      const done: string[] = [];
      for (const record of latest) {
        const migration = this.migrations.find((m) => m.version === record._id);
        if (!migration) throw new Error(`Applied migration ${record._id} is not in the registry`);
        await migration.down(this.db);
        await this.applied.deleteOne({ _id: record._id });
        done.push(record._id);
      }
      return done;
    });
  }

  async acquireLock(): Promise<void> {
    const now = this.now();
    const expiresAt = new Date(now.getTime() + LOCK_TTL_MS);
    try {
      await this.locks.insertOne({ _id: 'lock', owner: this.owner, expiresAt });
    } catch (error) {
      if (!(error instanceof MongoServerError) || error.code !== DUPLICATE_KEY) throw error;
      const takeover = await this.locks.findOneAndUpdate(
        { _id: 'lock', expiresAt: { $lte: now } },
        { $set: { owner: this.owner, expiresAt } },
      );
      if (!takeover) throw new MigrationLockedError();
    }
  }

  async releaseLock(): Promise<void> {
    await this.locks.deleteOne({ _id: 'lock', owner: this.owner });
  }

  private async withLock<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquireLock();
    try {
      return await fn();
    } finally {
      await this.releaseLock();
    }
  }

  private async appliedVersions(): Promise<Set<string>> {
    const docs = await this.applied.find({}, { projection: { _id: 1 } }).toArray();
    return new Set(docs.map((d) => d._id));
  }
}
