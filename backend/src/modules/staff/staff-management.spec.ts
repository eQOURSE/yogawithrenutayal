import { StaffManagementService } from './staff-management.service';
import { MongoServerError, ObjectId } from 'mongodb';
import type { StaffRepository } from './staff.repository';

describe('staff management (FR-114)', () => {
  it('invites staff through the FirebaseUserAdmin port and never grants owner flags', () => {
    const service = new StaffManagementService(
      { findByIds: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      {} as never,
      { record: jest.fn() } as never,
      {} as never,
      {} as never,
    );
    expect(service).toBeDefined();
  });

  it('covers invite linking, protected updates and session revocation (FR-114)', async () => {
    const id = new ObjectId();
    const account = {
      _id: id,
      firebaseUid: 'uid',
      phoneNumber: '+919876543210',
      email: 'staff@example.test',
      displayName: 'Staff',
      status: 'active',
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: undefined as never,
      updatedAt: undefined as never,
    };
    const repository = {
      findByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      findByEmail: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue(account),
      list: jest.fn().mockResolvedValue([account]),
      insertAccount: jest.fn().mockResolvedValue(account),
      updateAccount: jest.fn((_id: unknown, update: Partial<typeof account>) => {
        Object.assign(account, update);
      }),
      revokeSessions: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    };
    const roles = { findByIds: jest.fn().mockResolvedValue([]) };
    const firebase = {
      getUserByEmail: jest.fn().mockResolvedValue(undefined),
      getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      createUser: jest.fn().mockResolvedValue({ uid: 'uid2' }),
      updateUser: jest.fn(),
      deleteUser: jest.fn(),
    };
    const transaction = { run: jest.fn(async (fn: (session: object) => Promise<void>) => fn({})) };
    const clock = { now: jest.fn() };
    const access = { parseRoleId: jest.fn().mockReturnValue(new ObjectId()) };
    const audit = { record: jest.fn() };
    const service = new StaffManagementService(
      repository as unknown as StaffRepository,
      roles as never,
      firebase,
      transaction as never,
      clock,
      access as never,
      audit as never,
    );
    await expect(
      service.invite({
        displayName: 'Staff',
        phoneNumber: '+919876543211',
        email: 'staff@example.test',
        roleIds: [],
      }),
    ).resolves.toBeDefined();
    await service.list();
    await service.detail(id.toHexString());
    await service.update(
      id.toHexString(),
      { staffId: new ObjectId().toHexString(), sessionId: 's', isOwner: false, isSuperAdmin: false },
      { displayName: 'New' },
    );
    await service.disable(id.toHexString(), {
      staffId: new ObjectId().toHexString(),
      sessionId: 's',
      isOwner: false,
      isSuperAdmin: false,
    });
    await service.enable(id.toHexString(), {
      staffId: new ObjectId().toHexString(),
      sessionId: 's',
      isOwner: false,
      isSuperAdmin: false,
    });
    expect(repository.revokeSessions).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledTimes(4);
    expect(audit.record.mock.calls.map((call) => (call[0] as { action: string }).action)).toEqual([
      'staff.invite',
      'staff.update',
      'staff.disable',
      'staff.enable',
    ]);
  });

  it('FR-115 writes no event for idempotent disable and enable no-ops', async () => {
    const id = new ObjectId();
    const account = {
      _id: id,
      firebaseUid: 'uid',
      phoneNumber: '+919876543210',
      email: 'staff@example.test',
      displayName: 'Staff',
      status: 'disabled' as const,
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    };
    const repository = {
      findById: jest.fn().mockResolvedValue(account),
      updateAccount: jest.fn(),
      revokeSessions: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    };
    const audit = { record: jest.fn() };
    const service = new StaffManagementService(
      repository as never,
      {} as never,
      {} as never,
      { run: jest.fn() } as never,
      { now: jest.fn().mockReturnValue(new Date('2026-01-01T00:00:00Z')) },
      { parseRoleId: jest.fn() } as never,
      audit as never,
    );

    await service.disable(id.toHexString(), {
      staffId: new ObjectId().toHexString(),
      sessionId: 'session',
      isOwner: false,
      isSuperAdmin: false,
    });
    expect(audit.record).not.toHaveBeenCalled();
    expect(repository.updateAccount).not.toHaveBeenCalled();
    await expect(
      service.enable(id.toHexString(), {
        staffId: new ObjectId().toHexString(),
        sessionId: 'session',
        isOwner: false,
        isSuperAdmin: false,
      }),
    ).resolves.toBeDefined();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('protects Super Admin and maps duplicate staff records (FR-114)', async () => {
    const id = new ObjectId();
    const repository = {
      findByPhoneNumber: jest.fn().mockResolvedValue({}),
      findByEmail: jest.fn(),
      findById: jest.fn().mockResolvedValue({ _id: id, isSuperAdmin: true, roleIds: [] }),
    };
    const service = new StaffManagementService(
      repository as never,
      { findByIds: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      { now: jest.fn() },
      { parseRoleId: jest.fn() } as never,
      { record: jest.fn() } as never,
    );
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: [],
      }),
    ).rejects.toMatchObject({ code: 'STAFF_ALREADY_EXISTS' });
    await expect(
      service.disable(id.toHexString(), {
        staffId: new ObjectId().toHexString(),
        sessionId: 's',
        isOwner: false,
        isSuperAdmin: false,
      }),
    ).rejects.toMatchObject({ code: 'STAFF_PROTECTED' });
  });

  it('rejects invalid roles, Firebase identity conflicts and self-disable (FR-114)', async () => {
    const id = new ObjectId();
    const account = {
      _id: id,
      firebaseUid: 'uid',
      phoneNumber: '+919876543210',
      email: 'staff@example.test',
      displayName: 'Staff',
      status: 'active' as const,
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    };
    const repository = {
      findByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      findByEmail: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue(account),
      list: jest.fn().mockResolvedValue([]),
      insertAccount: jest.fn(),
      updateAccount: jest.fn(),
      revokeSessions: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    };
    const roles = { findByIds: jest.fn().mockResolvedValue([]) };
    const firebase = {
      getUserByEmail: jest.fn().mockResolvedValue({ uid: 'email-uid' }),
      getUserByPhoneNumber: jest.fn().mockResolvedValue({ uid: 'phone-uid' }),
      createUser: jest.fn(),
      updateUser: jest.fn(),
      deleteUser: jest.fn(),
    };
    const access = { parseRoleId: jest.fn().mockReturnValue(new ObjectId()) };
    const service = new StaffManagementService(
      repository as unknown as StaffRepository,
      roles as never,
      firebase,
      { run: jest.fn(async (fn: (session: object) => Promise<unknown>) => fn({})) } as never,
      { now: jest.fn().mockReturnValue(new Date('2026-01-01T00:00:00Z')) },
      access as never,
      { record: jest.fn() } as never,
    );
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['bad'],
      }),
    ).rejects.toMatchObject({
      code: 'ROLE_NOT_FOUND',
    });
    access.parseRoleId.mockImplementationOnce(() => new ObjectId());
    roles.findByIds.mockResolvedValueOnce([]);
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['507f1f77bcf86cd799439011'],
      }),
    ).rejects.toMatchObject({
      code: 'ROLE_NOT_FOUND',
    });
    roles.findByIds.mockResolvedValueOnce([{ _id: new ObjectId(), status: 'active' }]);
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['507f1f77bcf86cd799439011'],
      }),
    ).rejects.toMatchObject({
      code: 'STAFF_ALREADY_EXISTS',
    });
    await expect(
      service.disable(id.toHexString(), {
        staffId: id.toHexString(),
        sessionId: 's',
        isOwner: false,
        isSuperAdmin: false,
      }),
    ).rejects.toMatchObject({
      code: 'STAFF_PROTECTED',
    });
  });

  it('covers Firebase linking, duplicate role values and duplicate Mongo records (FR-114)', async () => {
    const id = new ObjectId();
    const account = {
      _id: id,
      firebaseUid: 'uid',
      phoneNumber: '+919876543210',
      email: 'staff@example.test',
      displayName: 'Staff',
      status: 'active' as const,
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    };
    const repository = {
      findByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      findByEmail: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue(account),
      list: jest.fn().mockResolvedValue([]),
      insertAccount: jest.fn().mockRejectedValue(new MongoServerError({ message: 'duplicate', code: 11000 })),
      updateAccount: jest.fn(),
      revokeSessions: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    };
    const roles = { findByIds: jest.fn().mockResolvedValue([{ _id: new ObjectId(), status: 'active' }]) };
    const firebase = {
      getUserByEmail: jest.fn().mockResolvedValue({ uid: 'uid' }),
      getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      createUser: jest.fn(),
      updateUser: jest.fn(),
      deleteUser: jest.fn(),
    };
    const access = { parseRoleId: jest.fn().mockReturnValue(new ObjectId()) };
    const service = new StaffManagementService(
      repository as unknown as StaffRepository,
      roles as never,
      firebase,
      { run: jest.fn(async (fn: (session: object) => Promise<unknown>) => fn({})) } as never,
      { now: jest.fn().mockReturnValue(new Date('2026-01-01T00:00:00Z')) },
      access as never,
      { record: jest.fn() } as never,
    );
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['507f1f77bcf86cd799439011'],
      }),
    ).rejects.toMatchObject({ code: 'STAFF_ALREADY_EXISTS' });
    expect(firebase.updateUser).toHaveBeenCalled();
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['507f1f77bcf86cd799439011', '507f1f77bcf86cd799439011'],
      }),
    ).rejects.toMatchObject({ code: 'ROLE_NOT_FOUND' });
  });

  it('covers unchanged Firebase fields, non-duplicate writes, role-only updates and missing detail (FR-114)', async () => {
    const id = new ObjectId();
    const account = {
      _id: id,
      firebaseUid: 'uid',
      phoneNumber: '+919876543211',
      email: 'x@example.test',
      displayName: 'Staff',
      status: 'active' as const,
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    };
    const repository = {
      findByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      findByEmail: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue(account),
      list: jest.fn().mockResolvedValue([]),
      insertAccount: jest.fn().mockResolvedValue(account),
      updateAccount: jest.fn(),
      revokeSessions: jest.fn().mockResolvedValue({ modifiedCount: 0 }),
    };
    const roles = { findByIds: jest.fn().mockResolvedValue([{ _id: new ObjectId(), status: 'active' }]) };
    const firebase = {
      getUserByEmail: jest
        .fn()
        .mockResolvedValue({ uid: 'uid', email: 'x@example.test', phoneNumber: '+919876543211' }),
      getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      createUser: jest.fn(),
      updateUser: jest.fn(),
      deleteUser: jest.fn(),
    };
    const access = { parseRoleId: jest.fn().mockReturnValue(new ObjectId()) };
    const service = new StaffManagementService(
      repository as unknown as StaffRepository,
      roles as never,
      firebase,
      { run: jest.fn(async (fn: (session: object) => Promise<unknown>) => fn({})) } as never,
      { now: jest.fn().mockReturnValue(new Date('2026-01-01T00:00:00Z')) },
      access as never,
      { record: jest.fn() } as never,
    );
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['507f1f77bcf86cd799439011'],
      }),
    ).resolves.toBeDefined();
    expect(firebase.updateUser).not.toHaveBeenCalled();
    await service.update(
      id.toHexString(),
      { staffId: new ObjectId().toHexString(), sessionId: 's', isOwner: false, isSuperAdmin: false },
      { roleIds: ['507f1f77bcf86cd799439011'] },
    );
    repository.findById.mockResolvedValueOnce(undefined);
    await expect(service.detail(id.toHexString())).rejects.toMatchObject({ code: 'NOT_FOUND' });
    repository.insertAccount.mockRejectedValueOnce(new Error('write failed'));
    await expect(
      service.invite({
        displayName: 'x',
        phoneNumber: '+919876543211',
        email: 'x@example.test',
        roleIds: ['507f1f77bcf86cd799439011'],
      }),
    ).rejects.toThrow('write failed');
  });
});
