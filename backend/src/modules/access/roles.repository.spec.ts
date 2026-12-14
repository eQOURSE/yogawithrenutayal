import { ObjectId } from 'mongodb';
import { RolesRepository } from './roles.repository';

describe('RolesRepository (FR-109)', () => {
  it('delegates role lookups, listing, insertion and updates', async () => {
    const collection = {
      findOne: jest.fn().mockResolvedValue(undefined),
      find: jest.fn().mockReturnValue({
        toArray: jest.fn().mockResolvedValue([]),
        sort: jest.fn().mockReturnValue({ toArray: jest.fn().mockResolvedValue([]) }),
      }),
      insertOne: jest.fn().mockResolvedValue({}),
      updateOne: jest.fn().mockResolvedValue({}),
    };
    const repo = new RolesRepository({ collection: jest.fn().mockReturnValue(collection) } as never);
    const id = new ObjectId();
    const now = new Date('2026-01-01T00:00:00Z');
    await repo.findById(id);
    await repo.findByNameKey('support');
    await repo.findByIds([id]);
    await repo.list('active');
    await repo.insert({
      name: 'Support',
      nameKey: 'support',
      description: 'x',
      permissions: ['roles.manage'],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    await repo.update(id, { description: 'updated' });
    expect(collection.findOne).toHaveBeenCalledTimes(2);
    expect(collection.updateOne).toHaveBeenCalled();
  });
});
