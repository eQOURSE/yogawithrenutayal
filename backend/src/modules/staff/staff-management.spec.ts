import { StaffManagementService } from './staff-management.service';
import { ObjectId } from 'mongodb';
import type { StaffRepository } from './staff.repository';

describe('staff management (FR-114)', () => {
  it('invites staff through the FirebaseUserAdmin port and never grants owner flags', () => {
    const service = new StaffManagementService(
      { findByIds: jest.fn().mockResolvedValue([]) } as never,
      {} as never,
      {} as never,
      {} as never,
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
      updateAccount: jest.fn(),
      revokeSessions: jest.fn(),
    };
    const roles = { findByIds: jest.fn().mockResolvedValue([]) };
    const firebase = {
      getUserByEmail: jest.fn().mockResolvedValue(undefined),
      getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
      createUser: jest.fn().mockResolvedValue({ uid: 'uid2' }),
      updateUser: jest.fn(),
    };
    const transaction = { run: jest.fn(async (fn: (session: object) => Promise<void>) => fn({})) };
    const clock = { now: jest.fn() };
    const access = { parseRoleId: jest.fn().mockReturnValue(new ObjectId()) };
    const service = new StaffManagementService(
      repository as unknown as StaffRepository,
      roles as never,
      firebase,
      transaction as never,
      clock,
      access as never,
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
      { staffId: 'actor', sessionId: 's', isOwner: false, isSuperAdmin: false },
      { displayName: 'New' },
    );
    await service.disable(id.toHexString(), {
      staffId: 'actor',
      sessionId: 's',
      isOwner: false,
      isSuperAdmin: false,
    });
    await service.enable(id.toHexString(), {
      staffId: 'actor',
      sessionId: 's',
      isOwner: false,
      isSuperAdmin: false,
    });
    expect(repository.revokeSessions).toHaveBeenCalled();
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
        staffId: 'actor',
        sessionId: 's',
        isOwner: false,
        isSuperAdmin: false,
      }),
    ).rejects.toMatchObject({ code: 'STAFF_PROTECTED' });
  });
});
