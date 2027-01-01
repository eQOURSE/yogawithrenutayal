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
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-01T00:00:00Z'),
      }),
      insert: jest.fn().mockImplementation((value: Record<string, unknown>) => ({ ...value, _id: id })),
      update: jest.fn(),
      list: jest.fn().mockResolvedValue([]),
    };
    const access = {
      catalogue: jest.fn().mockReturnValue([]),
      validatePermissions: jest.fn(),
      parseRoleId: jest.fn().mockReturnValue(id),
      now: jest.fn().mockReturnValue(new Date('2026-01-01T00:00:00Z')),
    };
    const transaction = { run: jest.fn((fn: (session: object) => Promise<unknown>) => fn({})) };
    const audit = { record: jest.fn() };
    return {
      service: new RolesService(repository as never, access as never, transaction as never, audit as never),
      repository,
      access,
      audit,
    };
  }

  it('creates, lists, updates, archives and restores roles (FR-109)', async () => {
    const { service, repository, audit } = make();
    await expect(
      service.create({ name: 'Support', description: 'x', permissions: ['roles.manage'] }),
    ).resolves.toMatchObject({ name: 'Support' });
    await service.list('active');
    await service.update(id.toHexString(), { description: 'updated' });
    await service.archive(id.toHexString());
    repository.findById.mockResolvedValueOnce({
      _id: id,
      name: 'Support',
      description: 'updated',
      permissions: ['roles.manage'],
      status: 'archived',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    });
    await service.restore(id.toHexString());
    expect(repository.update).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledTimes(4);
    expect(audit.record.mock.calls.map((call) => (call[0] as { action: string }).action)).toEqual([
      'role.create',
      'role.update',
      'role.archive',
      'role.restore',
    ]);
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

  it('covers missing roles, same-name updates and validation failures (FR-109)', async () => {
    const { service, repository } = make();
    repository.findById.mockResolvedValueOnce(undefined);
    await expect(service.update(id.toHexString(), { name: 'New' })).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    repository.findById.mockResolvedValueOnce({
      _id: id,
      name: 'Support',
      description: 'x',
      permissions: ['roles.manage'],
      status: 'active',
      createdAt: new Date('2026-01-01T00:00:00Z'),
      updatedAt: new Date('2026-01-01T00:00:00Z'),
    });
    repository.findByNameKey.mockResolvedValueOnce({ _id: id });
    await expect(service.update(id.toHexString(), { name: 'Support' })).resolves.toMatchObject({
      id: id.toHexString(),
    });
    await expect(
      service.create({ name: 'x', description: 'x', permissions: ['roles.manage'] }),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    repository.findById.mockResolvedValueOnce(undefined);
    await expect(service.archive(id.toHexString())).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });
});
