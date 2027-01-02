import * as bootstrapModule from './staff-bootstrap';
import { ObjectId } from 'mongodb';
import { FixedClock } from '../core/clock/clock';
import { TransactionRunner } from '../core/database/transaction-runner';
import { AuditRepository } from '../modules/audit/audit.repository';
import { AuditService } from '../modules/audit/audit.service';
import { auditMigration } from '../modules/audit/migrations/0005-audit';
import { openTestDatabase } from '../../test/support/mongo';

jest.mock('firebase-admin/app', () => ({
  cert: jest.fn(),
  getApps: jest.fn(() => []),
  initializeApp: jest.fn(),
}));
jest.mock('firebase-admin/auth', () => ({ getAuth: jest.fn() }));

describe('staff bootstrap ordering (FR-110)', () => {
  it('FR-115 bootstraps and audits against the in-memory replica set', async () => {
    const testDatabase = await openTestDatabase('bootstrap');
    try {
      await auditMigration.up(testDatabase.db);
      const auth = {
        getUserByEmail: jest.fn().mockResolvedValue(undefined),
        getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
        createUser: jest.fn().mockResolvedValue({
          uid: 'firebase-uid',
          email: 'owner@example.test',
          phoneNumber: '+911234567890',
        }),
        updateUser: jest.fn(),
      };
      const id = await bootstrapModule.bootstrapStaffWithDeps(
        { phone: '+911234567890', email: 'owner@example.test', name: 'Owner' },
        {
          auth,
          accounts: testDatabase.db.collection('staff_accounts'),
          transaction: new TransactionRunner(testDatabase.client),
          audit: new AuditService(
            new AuditRepository(testDatabase.db),
            new FixedClock('2026-01-01T00:00:00Z'),
          ),
          now: new Date('2026-01-01T00:00:00Z'),
        },
      );
      const events = await testDatabase.db.collection('audit_events').find().toArray();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        action: 'staff.bootstrap',
        actor: { type: 'cli' },
        target: { type: 'staff', id },
        metadata: { isSuperAdmin: true, isOwner: true },
      });
    } finally {
      await testDatabase.drop();
    }
  });

  it('FR-115 allows exactly one concurrent bootstrap and records exactly one event', async () => {
    const testDatabase = await openTestDatabase('bootstrap-concurrent');
    try {
      await auditMigration.up(testDatabase.db);
      const auth = {
        getUserByEmail: jest.fn().mockResolvedValue(undefined),
        getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
        createUser: jest.fn().mockResolvedValue({
          uid: 'firebase-uid-concurrent',
          email: 'owner@example.test',
          phoneNumber: '+911234567890',
        }),
        updateUser: jest.fn(),
      };
      const makeDeps = () => ({
        auth,
        accounts: testDatabase.db.collection('staff_accounts'),
        transaction: new TransactionRunner(testDatabase.client),
        audit: new AuditService(new AuditRepository(testDatabase.db), new FixedClock('2026-01-01T00:00:00Z')),
        now: new Date('2026-01-01T00:00:00Z'),
      });
      const input = { phone: '+911234567890', email: 'owner@example.test', name: 'Owner' };
      const results = await Promise.allSettled([
        bootstrapModule.bootstrapStaffWithDeps(input, makeDeps()),
        bootstrapModule.bootstrapStaffWithDeps(input, makeDeps()),
      ]);
      expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
      expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
      expect(
        (results.find((result) => result.status === 'rejected') as PromiseRejectedResult).reason,
      ).toMatchObject({ message: 'A Super Admin already exists' });
      expect(await testDatabase.db.collection('staff_accounts').countDocuments({ isSuperAdmin: true })).toBe(
        1,
      );
      expect(
        await testDatabase.db.collection('audit_events').countDocuments({ action: 'staff.bootstrap' }),
      ).toBe(1);
    } finally {
      await testDatabase.drop();
    }
  });

  it('FR-115 records bootstrap inside the upsert transaction without PII', async () => {
    const staffId = new ObjectId();
    const auth = {
      getUserByEmail: jest.fn().mockResolvedValue(undefined),
      getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      createUser: jest.fn().mockResolvedValue({
        uid: 'firebase-uid',
        email: 'owner@example.test',
        phoneNumber: '+911234567890',
      }),
      updateUser: jest.fn(),
    };
    const accounts = {
      countDocuments: jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockResolvedValue({ _id: staffId }),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const transaction = { run: jest.fn(async (fn: (session: object) => Promise<unknown>) => fn({})) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const bootstrap = (
      bootstrapModule as unknown as {
        bootstrapStaffWithDeps: (input: unknown, deps: unknown) => Promise<string>;
      }
    ).bootstrapStaffWithDeps;

    await expect(
      bootstrap(
        { phone: '+911234567890', email: 'owner@example.test', name: 'Owner' },
        { auth: auth as never, accounts: accounts as never, transaction, audit, now: new Date('2026-01-01') },
      ),
    ).resolves.toBe(staffId.toHexString());
    expect(transaction.run).toHaveBeenCalledTimes(1);
    expect(accounts.findOne).toHaveBeenCalledWith(
      { firebaseUid: 'firebase-uid' },
      expect.objectContaining({ session: expect.anything() }),
    );
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'staff.bootstrap',
        actor: { type: 'cli' },
        target: { type: 'staff', id: staffId.toHexString() },
        metadata: { isSuperAdmin: true, isOwner: true },
      }),
      expect.anything(),
    );
    const event = JSON.stringify(audit.record.mock.calls[0]?.[0]);
    expect(event).not.toMatch(/owner@example\.test|\+911234567890|"Owner"|firebase-uid/);
  });

  it('FR-115 rolls back the bootstrap upsert when audit recording fails', async () => {
    const accounts = {
      countDocuments: jest.fn().mockResolvedValue(0),
      findOne: jest.fn().mockResolvedValue(null),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const audit = { record: jest.fn().mockRejectedValue(new Error('audit failed')) };
    const transaction = {
      run: jest.fn(async (fn: (session: object) => Promise<unknown>) => fn({})),
    };
    const bootstrap = (
      bootstrapModule as unknown as {
        bootstrapStaffWithDeps: (input: unknown, deps: unknown) => Promise<string>;
      }
    ).bootstrapStaffWithDeps;

    await expect(
      bootstrap(
        { phone: '+911234567890', email: 'owner@example.test', name: 'Owner' },
        {
          auth: {
            getUserByEmail: jest.fn().mockResolvedValue(undefined),
            getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
            createUser: jest.fn().mockResolvedValue({ uid: 'uid' }),
            updateUser: jest.fn(),
          },
          accounts: accounts as never,
          transaction,
          audit,
        },
      ),
    ).rejects.toThrow('audit failed');
    expect(accounts.updateOne).toHaveBeenCalled();
  });

  it('reports the PowerShell hint for bare arguments (FR-110)', async () => {
    const phone = '+911234567890';
    const email = 'owner@example.test';
    await expect(bootstrapModule.bootstrapStaff([phone, email, 'Owner'])).rejects.toThrow(
      /Flags were not received.*npm run staff:bootstrap '--'/,
    );
  });

  it('checks Mongo for an existing owner before making any Firebase call', async () => {
    const auth = {
      getUserByEmail: jest.fn(),
      getUserByPhoneNumber: jest.fn(),
      createUser: jest.fn(),
      updateUser: jest.fn(),
    };
    const accounts = {
      countDocuments: jest.fn().mockResolvedValue(1),
      findOne: jest.fn(),
      updateOne: jest.fn(),
    };
    const bootstrap = (
      bootstrapModule as unknown as {
        bootstrapStaffWithDeps: (input: unknown, deps: unknown) => Promise<string>;
      }
    ).bootstrapStaffWithDeps;
    await expect(
      bootstrap(
        { phone: '+911234567890', email: 'owner@example.test', name: 'Owner' },
        { auth: auth as never, accounts: accounts as never },
      ),
    ).rejects.toThrow('A Super Admin already exists');
    expect(auth.getUserByEmail).not.toHaveBeenCalled();
    expect(auth.getUserByPhoneNumber).not.toHaveBeenCalled();
    expect(auth.createUser).not.toHaveBeenCalled();
    expect(auth.updateUser).not.toHaveBeenCalled();
  });
});
