import { ObjectId } from 'mongodb';
import { StaffRepository } from './staff.repository';

describe('StaffRepository (FR-114)', () => {
  it('delegates account and session operations to Mongo collections', async () => {
    const accountCollection = {
      findOne: jest.fn().mockResolvedValue(undefined),
      countDocuments: jest.fn().mockResolvedValue(1),
      find: jest.fn().mockReturnValue({
        sort: jest.fn().mockReturnValue({
          skip: jest.fn().mockReturnValue({
            limit: jest.fn().mockReturnValue({ toArray: jest.fn().mockResolvedValue([]) }),
          }),
        }),
      }),
      updateOne: jest.fn().mockResolvedValue({}),
      insertOne: jest.fn().mockResolvedValue({}),
    };
    const sessionCollection = {
      findOne: jest.fn().mockResolvedValue(undefined),
      updateOne: jest.fn().mockResolvedValue({}),
      updateMany: jest.fn().mockResolvedValue({}),
      insertOne: jest.fn().mockResolvedValue({}),
      countDocuments: jest.fn().mockResolvedValue(0),
    };
    const db = {
      collection: jest.fn().mockReturnValueOnce(accountCollection).mockReturnValueOnce(sessionCollection),
    };
    const repository = new StaffRepository(db as never);
    const id = new ObjectId();
    const now = new Date('2026-01-01T00:00:00Z');
    await repository.findByFirebaseUid('uid');
    await repository.findById(id);
    await repository.countSuperAdmins();
    await repository.findByPhoneNumber('+911234567890');
    await repository.findByEmail('x@example.test');
    await repository.list(1, 2);
    await repository.updateAccount(id, { status: 'active' });
    await repository.insertAccount({
      firebaseUid: 'u',
      phoneNumber: '+911234567890',
      displayName: 'x',
      status: 'active',
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: now,
      updatedAt: now,
    });
    await repository.updateLastSignIn(id, now);
    await repository.insertSession({
      _id: 's',
      staffId: id,
      createdAt: now,
      lastSeenAt: now,
      idleExpiresAt: now,
      absoluteExpiresAt: now,
    });
    await repository.findSession('s');
    await repository.updateSession('s', { revokedAt: now });
    await repository.revokeSessions(id, now);
    await repository.sessionCount();
    expect(accountCollection.findOne).toHaveBeenCalled();
    expect(sessionCollection.updateMany).toHaveBeenCalled();
  });
});
