import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { StaffRepository } from './staff.repository';

describe('StaffRepository (FR-110, FR-111)', () => {
  it('exposes account and session operations with optional transactions', async () => {
    const collection = {
      findOne: jest.fn().mockResolvedValue(null),
      countDocuments: jest.fn().mockResolvedValue(0),
      insertOne: jest.fn().mockResolvedValue({}),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const db = { collection: jest.fn(() => collection) } as never;
    const repo = new StaffRepository(db);
    const id = new ObjectId();
    const date = new FixedClock('2026-12-12T00:00:00Z').now();
    await repo.findByFirebaseUid('uid');
    await repo.findById(id);
    await repo.countSuperAdmins();
    await repo.insertAccount({
      firebaseUid: 'uid',
      phoneNumber: '+911234567890',
      displayName: 'A',
      status: 'active',
      isSuperAdmin: true,
      isOwner: true,
      roleIds: [],
      createdAt: date,
      updatedAt: date,
    });
    await repo.updateLastSignIn(id, date);
    await repo.insertSession({
      _id: 's',
      staffId: id,
      createdAt: date,
      lastSeenAt: date,
      idleExpiresAt: date,
      absoluteExpiresAt: date,
    });
    await repo.findSession('s');
    await repo.updateSession('s', { revokedAt: date });
    await repo.sessionCount();
    expect(collection.findOne).toHaveBeenCalled();
    expect(collection.insertOne).toHaveBeenCalled();
    expect(collection.updateOne).toHaveBeenCalled();
  });
});
