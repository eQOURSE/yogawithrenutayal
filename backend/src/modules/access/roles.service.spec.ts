import { ObjectId } from 'mongodb';
import { RolesService } from './roles.service';

describe('RolesService (FR-109)', () => {
  const id = new ObjectId();
  function make() {
    const repository = {
      findByNameKey: jest.fn().mockResolvedValue(undefined),
      findById: jest.fn().mockResolvedValue({
        _id: id,
        name: 'Support',
        nameKey: 'support',
        description: 'x',
        permissions: ['roles.manage'],
        status: 'active',
        createdAt: undefined as never,
        updatedAt: undefined as never,
      }),
      insert: jest.fn().mockImplementation((value: Record<string, unknown>) => ({ ...value, _id: id })),
      update: jest.fn(),
      list: jest.fn().mockResolvedValue([]),
    };
    const access = {
      catalogue: jest.fn().mockReturnValue([]),
      validatePermissions: jest.fn(),
      parseRoleId: jest.fn().mockReturnValue(id),
      now: jest.fn(),
    };
    return { service: new RolesService(repository as never, access as never), repository, access };
  }

  it('creates, lists, updates, archives and restores roles (FR-109)', async () => {
    const { service, repository } = make();
    await expect(
      service.create({ name: 'Support', description: 'x', permissions: ['roles.manage'] }),
    ).resolves.toMatchObject({ name: 'Support' });
    await service.list('active');
    await service.update(id.toHexString(), { description: 'updated' });
    await service.archive(id.toHexString());
    await service.restore(id.toHexString());
    expect(repository.update).toHaveBeenCalled();
  });

  it('rejects duplicate names and edits to archived roles (FR-109)', async () => {
    const { service, repository } = make();
    repository.findByNameKey.mockResolvedValueOnce({ _id: new ObjectId() });
    await expect(
      service.create({ name: 'Support', description: 'x', permissions: ['roles.manage'] }),
    ).rejects.toMatchObject({ code: 'ROLE_NAME_TAKEN' });
    repository.findById.mockResolvedValueOnce({
      _id: id,
      status: 'archived',
      name: 'x',
      description: 'x',
      permissions: ['roles.manage'],
    });
    await expect(service.update(id.toHexString(), { name: 'New' })).rejects.toMatchObject({
      code: 'ROLE_ARCHIVED',
    });
  });
});
