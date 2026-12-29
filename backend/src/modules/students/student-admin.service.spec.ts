import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { StudentAdminService } from './student-admin.service';

describe('StudentAdminService (FR-112, FR-113, FR-115)', () => {
  const id = new ObjectId();
  const staffId = new ObjectId().toHexString();
  const account = {
    _id: id,
    firebaseUid: 'student-1',
    phoneNumber: '+919876543210',
    fullName: 'Student One',
    email: 'student@example.test',
    dateOfBirth: '2000-01-01',
    gender: 'other' as const,
    status: 'active' as const,
    createdAt: new Date('2026-12-17T00:00:00.000Z'),
    updatedAt: new Date('2026-12-17T00:00:00.000Z'),
    lastSignInAt: undefined,
  };

  function setup(overrides: Record<string, unknown> = {}) {
    const repository = {
      list: jest.fn().mockResolvedValue([account]),
      findById: jest.fn().mockResolvedValue(account),
      findAcceptances: jest
        .fn()
        .mockResolvedValue([{ type: 'terms', version: 1, acceptedAt: account.createdAt, source: 'mobile' }]),
      updateStatus: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      deleteSessionForAccount: jest.fn().mockResolvedValue({ deletedCount: 0 }),
      findByFirebaseUid: jest.fn().mockResolvedValue(null),
      insertAccount: jest.fn(),
      insertAcceptances: jest.fn(),
      updateDeletion: jest.fn(),
      ...overrides,
    };
    const transaction = { run: jest.fn((callback: (session: string) => unknown) => callback('session')) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const staff = {
      findById: jest.fn().mockResolvedValue({ isSuperAdmin: true }),
      findBootstrappedOwner: jest.fn().mockResolvedValue({ _id: new ObjectId() }),
    };
    const content = {
      findCurrentPolicy: jest
        .fn()
        .mockImplementation((type: string) => Promise.resolve({ type, version: 1 })),
    };
    const service = new StudentAdminService(
      repository as never,
      transaction as never,
      new FixedClock('2026-12-17T00:00:00.000Z'),
      audit as never,
      staff as never,
      content as never,
    );
    return { service, repository, transaction, audit, staff, content };
  }

  it('FR-112 filters list, emits a cursor, and returns detail acceptances', async () => {
    const { service, repository } = setup({ list: jest.fn().mockResolvedValue([account, account]) });
    const listed = await service.list({ status: 'active', phone: account.phoneNumber, q: 'One+', limit: 1 });
    expect(repository.list).toHaveBeenCalledWith(
      expect.objectContaining({
        status: 'active',
        phoneNumber: account.phoneNumber,
        fullName: expect.any(Object),
      }),
      1,
      undefined,
    );
    expect(listed.nextCursor).toEqual(expect.any(String));
    const detail = await service.detail(id.toHexString(), true);
    expect('acceptances' in detail ? detail.acceptances : undefined).toHaveLength(1);
    await expect(service.detail(id.toHexString(), false)).resolves.toMatchObject({ id: id.toHexString() });
  });

  it('FR-112 handles empty results, missing records, and invalid cursors', async () => {
    const { service } = setup({
      list: jest.fn().mockResolvedValue([]),
      findById: jest.fn().mockResolvedValue(null),
    });
    await expect(service.list({ limit: 10 })).resolves.toEqual({ items: [] });
    await expect(service.detail(id.toHexString(), false)).rejects.toMatchObject({ code: 'NOT_FOUND' });
    await expect(service.list({ limit: 10, cursor: 'not-json' })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const missingFields = Buffer.from(JSON.stringify({}), 'utf8').toString('base64url');
    await expect(service.list({ limit: 10, cursor: missingFields })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const invalidDate = Buffer.from(
      JSON.stringify({ createdAt: 'not-a-date', id: id.toHexString() }),
      'utf8',
    ).toString('base64url');
    await expect(service.list({ limit: 10, cursor: invalidDate })).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    const validCursor = Buffer.from(
      JSON.stringify({ createdAt: account.createdAt.toISOString(), id: id.toHexString() }),
      'utf8',
    ).toString('base64url');
    await expect(service.list({ limit: 10, cursor: validCursor })).resolves.toEqual({ items: [] });
    await expect(service.detail('bad-id', false)).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('FR-011 returns only non-PII fields for purged accounts', async () => {
    const { service, repository } = setup({
      findById: jest.fn().mockResolvedValue({
        ...account,
        status: 'purged',
        phoneNumber: undefined,
        fullName: undefined,
        email: undefined,
        purgedAt: new Date('2026-12-17T01:00:00.000Z'),
      }),
    });
    await expect(service.detail(id.toHexString(), true)).resolves.toEqual({
      id: id.toHexString(),
      status: 'purged',
      purgedAt: '2026-12-17T01:00:00.000Z',
      createdAt: account.createdAt.toISOString(),
    });
    expect(repository.findAcceptances).not.toHaveBeenCalled();
  });

  it('FR-112 rejects invalid reasons, state, and matched writes transactionally', async () => {
    const { service, repository, audit } = setup({
      updateStatus: jest.fn().mockResolvedValue({ matchedCount: 0 }),
    });
    await expect(service.suspend(id.toHexString(), staffId, '1234')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    await expect(
      service.suspend(id.toHexString(), staffId, 'valid reason', 'x'.repeat(501)),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    await expect(service.suspend(id.toHexString(), staffId, 'x'.repeat(500), 'note')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    await expect(service.suspend(id.toHexString(), staffId, 'valid reason')).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(repository.updateStatus).toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('FR-112 maps missing and rejected transactional transitions without auditing', async () => {
    const missing = setup({ findById: jest.fn().mockResolvedValue(null) });
    await expect(missing.service.block(id.toHexString(), staffId, 'Permanent block')).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    const blocked = setup({ findById: jest.fn().mockResolvedValue({ ...account, status: 'blocked' }) });
    await expect(
      blocked.service.liftSuspension(id.toHexString(), staffId, 'Cannot lift block'),
    ).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(blocked.audit.record).not.toHaveBeenCalled();
  });

  it('FR-113 records no subscription change and supports a session-free block', async () => {
    const { service, repository, audit } = setup({
      findById: jest.fn().mockResolvedValue({ ...account, status: 'suspended' }),
      deleteSessionForAccount: jest.fn().mockResolvedValue({ deletedCount: 0 }),
    });
    const result = await service.block(id.toHexString(), staffId, 'Permanent block');
    expect(result.status).toBe('blocked');
    expect(repository.deleteSessionForAccount).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ metadata: expect.objectContaining({ sessionRevoked: false }) }),
      'session',
    );
  });

  it('FR-115 rejects an invalid staff identifier before recording an event', async () => {
    const { service, transaction } = setup();
    await expect(service.block(id.toHexString(), 'bad-staff-id', 'Permanent block')).rejects.toBeInstanceOf(
      AppError,
    );
    expect(transaction.run).not.toHaveBeenCalled();
  });

  it('FR-112,FR-115 seeds four dev students idempotently and audits the suspension as cli', async () => {
    const ownerId = new ObjectId();
    const existing = new Set<string>();
    const seeded = setup({
      staff: { findById: jest.fn(), findBootstrappedOwner: jest.fn().mockResolvedValue({ _id: ownerId }) },
      findByFirebaseUid: jest
        .fn()
        .mockImplementation((uid: string) =>
          Promise.resolve(existing.has(uid) ? { ...account, firebaseUid: uid } : null),
        ),
      insertAccount: jest.fn().mockImplementation((value: { firebaseUid: string }) => {
        existing.add(value.firebaseUid);
        return Promise.resolve({ ...account, ...value, _id: new ObjectId() });
      }),
      insertAcceptances: jest.fn().mockResolvedValue(undefined),
      updateDeletion: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    });
    const seedDevStudents = (
      seeded.service as unknown as {
        seedDevStudents: () => Promise<unknown>;
      }
    ).seedDevStudents;
    expect(typeof seedDevStudents).toBe('function');
    await expect(seedDevStudents.call(seeded.service)).resolves.toEqual({
      created: 4,
      active: 2,
      suspended: 1,
      pendingDeletion: 1,
    });
    await expect(seedDevStudents.call(seeded.service)).resolves.toEqual({
      created: 0,
      active: 0,
      suspended: 0,
      pendingDeletion: 0,
    });
    expect((seeded.repository as Record<string, jest.Mock>).insertAcceptances).toHaveBeenCalledTimes(4);
    expect(seeded.audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ actor: { type: 'cli' }, action: 'student.suspend' }),
      'session',
    );
  });

  it('FR-112 refuses the dev seed when no bootstrapped owner exists', async () => {
    const seeded = setup();
    seeded.staff.findBootstrappedOwner.mockResolvedValue(null);
    const seedDevStudents = (
      seeded.service as unknown as {
        seedDevStudents: () => Promise<unknown>;
      }
    ).seedDevStudents;
    await expect(seedDevStudents.call(seeded.service)).rejects.toMatchObject({
      code: 'DEV_STUDENT_OWNER_REQUIRED',
    });
  });
});
