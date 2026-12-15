import { readFileSync } from 'node:fs';
import path from 'node:path';
import type { Db } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { MIGRATIONS } from '../../core/database/migrations';
import { MigrationRunner } from '../../core/database/migrations/migration-runner';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { openTestDatabase, type TestDatabase } from '../../../test/support/mongo';
import { AuditRepository } from './audit.repository';
import { AuditService } from './audit.service';
import { auditMigration } from './migrations/0005-audit';
import { verifyAuditChain } from '../../cli/audit-verify';

async function recordEvents(count: number, testDatabase: TestDatabase) {
  const client = testDatabase.client;
  const repository = new AuditRepository(testDatabase.db);
  const service = new AuditService(repository, new FixedClock('2026-01-01T00:00:00Z'));
  const runner = new TransactionRunner(client);
  await Promise.all(
    Array.from({ length: count }, (_, index) =>
      runner.run((session) =>
        service.record(
          {
            action: 'staff.sign_in',
            actor: { type: 'system' },
            target: { type: 'staff', id: `staff-${index}` },
            metadata: { provider: 'phone' },
          },
          session,
        ),
      ),
    ),
  );
}

describe('FR-115, FR-116 and FR-117 audit proofs', () => {
  it('FR-115 records ten concurrent events gap-free and verifies the chain', async () => {
    const testDatabase = await openTestDatabase('audit-concurrency');
    try {
      await auditMigration.up(testDatabase.db);
      const repository = new AuditRepository(testDatabase.db);
      let attempts = 0;
      let reads = 0;
      let barrierTimedOut = false;
      let forceRetry = false;
      let forcedRetry = false;
      let releaseReads!: () => void;
      const allRead = new Promise<void>((resolve) => {
        releaseReads = resolve;
      });
      const barrierTimeout = setTimeout(() => {
        barrierTimedOut = true;
        forceRetry = true;
        releaseReads();
      }, 2_000);
      const originalHead = repository.head.bind(repository);
      jest.spyOn(repository, 'head').mockImplementation(async (session) => {
        const head = await originalHead(session);
        reads += 1;
        if (reads === 10) releaseReads();
        if (reads <= 10) await allRead;
        return head;
      });
      const originalAdvanceHead = repository.advanceHead.bind(repository);
      jest.spyOn(repository, 'advanceHead').mockImplementation(async (previousSeq, seq, hash, session) => {
        const advanced = await originalAdvanceHead(previousSeq, seq, hash, session);
        if (forceRetry && !forcedRetry) {
          forcedRetry = true;
          return false;
        }
        return advanced;
      });
      const service = new AuditService(repository, new FixedClock('2026-01-01T00:00:00Z'));
      const runner = new TransactionRunner(testDatabase.client);
      try {
        await Promise.all(
          Array.from({ length: 10 }, (_, index) =>
            runner.run(async (session) => {
              attempts += 1;
              return service.record(
                {
                  action: 'staff.sign_in',
                  actor: { type: 'system' },
                  target: { type: 'staff', id: `staff-${index}` },
                  metadata: { provider: 'phone' },
                },
                session,
              );
            }),
          ),
        );
      } finally {
        clearTimeout(barrierTimeout);
      }
      const events = await testDatabase.db
        .collection<{ seq: number; prevHash: string; hash: string }>('audit_events')
        .find()
        .sort({ seq: 1 })
        .toArray();
      expect(events.map((event) => event.seq)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
      expect(new Set(events.map((event) => event.seq)).size).toBe(10);
      expect(events.map((event) => event.prevHash)).toEqual([
        '0'.repeat(64),
        ...events.slice(0, -1).map((event) => event.hash),
      ]);
      expect((await verifyAuditChain(testDatabase.db)).output).toMatch(/^OK:/);
      if (barrierTimedOut) expect(forcedRetry).toBe(true);
      expect(attempts).toBeGreaterThan(10);
      process.stdout.write(
        `AUDIT_TRANSACTION_ATTEMPTS=${attempts} AUDIT_BARRIER_FALLBACK=${barrierTimedOut}\n`,
      );
    } finally {
      await testDatabase.drop();
    }
  }, 15_000);

  it.each([
    [
      'metadata',
      async (db: Db) =>
        db.collection('audit_events').updateOne({ seq: 1 }, { $set: { 'metadata.provider': 'tampered' } }),
    ],
    [
      'hash',
      async (db: Db) =>
        db.collection('audit_events').updateOne({ seq: 1 }, { $set: { hash: 'f'.repeat(64) } }),
    ],
    ['seq', async (db: Db) => db.collection('audit_events').updateOne({ seq: 1 }, { $set: { seq: 9 } })],
    ['delete', async (db: Db) => db.collection('audit_events').deleteOne({ seq: 1 })],
    [
      'head',
      async (db: Db) =>
        db
          .collection<{ _id: string }>('audit_chain')
          .updateOne({ _id: 'head' }, { $set: { hash: 'f'.repeat(64) } }),
    ],
  ])('FR-117 reports a broken chain for tampered %s data without metadata', async (_name, tamper) => {
    const testDatabase = await openTestDatabase('audit-tamper');
    try {
      await auditMigration.up(testDatabase.db);
      await recordEvents(2, testDatabase);
      await tamper(testDatabase.db);
      const result = await verifyAuditChain(testDatabase.db);
      expect(result.code).toBe(1);
      expect(result.output).toMatch(/^BROKEN at seq \d+/);
      expect(result.output).not.toContain('provider');
      expect(result.output).not.toContain('phone');
    } finally {
      await testDatabase.drop();
    }
  });

  it('FR-116 enforces audit-event immutability in the router, OpenAPI, and repository', () => {
    const openApi = JSON.parse(
      readFileSync(path.resolve(__dirname, '../../../../docs/api/openapi.json'), 'utf8'),
    ) as {
      paths: Record<string, Record<string, unknown>>;
    };
    const methods = Object.keys(openApi.paths['/v1/admin/audit-events'] ?? {});
    expect(methods).toEqual(['get']);
    const controller = readFileSync(path.resolve(__dirname, 'audit.controller.ts'), 'utf8');
    expect(controller).not.toMatch(/@(Post|Put|Patch|Delete)\b/);
    const repository = readFileSync(path.resolve(__dirname, 'audit.repository.ts'), 'utf8');
    expect(repository).not.toMatch(/\b(update|delete|remove|replace|drop)\s*\(/);
    expect(repository).toMatch(/advanceHead\s*\(/);
  });

  it('FR-116 runs migration 0005 twice without changing indexes or the head', async () => {
    const testDatabase = await openTestDatabase('audit-migration');
    try {
      const runner = new MigrationRunner(
        testDatabase.db,
        [auditMigration],
        () => new Date('2026-01-01T00:00:00Z'),
      );
      await expect(runner.up()).resolves.toEqual(['0005']);
      const beforeIndexes = await testDatabase.db.collection('audit_events').indexes();
      const beforeHead = await testDatabase.db
        .collection<{ _id: string }>('audit_chain')
        .findOne({ _id: 'head' });
      await auditMigration.up(testDatabase.db);
      await expect(runner.up()).resolves.toEqual([]);
      expect(await testDatabase.db.collection('audit_events').indexes()).toEqual(beforeIndexes);
      expect(
        await testDatabase.db.collection<{ _id: string }>('audit_chain').findOne({ _id: 'head' }),
      ).toEqual(beforeHead);
      expect(MIGRATIONS.map((migration) => migration.version)).toContain('0005');
      await auditMigration.down(testDatabase.db);
      await auditMigration.down(testDatabase.db);
    } finally {
      await testDatabase.drop();
    }
  });

  it('FR-117 covers repository paging, ascending verification reads, and missing heads', async () => {
    const testDatabase = await openTestDatabase('audit-repository');
    try {
      await auditMigration.up(testDatabase.db);
      await recordEvents(2, testDatabase);
      const repository = new AuditRepository(testDatabase.db);
      expect(await repository.page({}, 1)).toHaveLength(2);
      expect(await repository.page({}, 1, 2)).toHaveLength(1);
      expect(await repository.findAscending().toArray()).toHaveLength(2);
      expect(await repository.getChainHead()).toMatchObject({ seq: 2 });
      await testDatabase.db.collection('audit_chain').drop();
      await expect(repository.head(undefined as never)).resolves.toBeNull();
    } finally {
      await testDatabase.drop();
    }
  });
});
