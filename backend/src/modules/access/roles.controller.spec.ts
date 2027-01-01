import { RolesController } from './roles.controller';

describe('RolesController (FR-109)', () => {
  it('normalizes role list filters and delegates every mutation', async () => {
    const service = {
      catalogue: jest.fn().mockReturnValue([]),
      list: jest.fn().mockResolvedValue([]),
      create: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      archive: jest.fn().mockResolvedValue({}),
      restore: jest.fn().mockResolvedValue({}),
    };
    const controller = new RolesController(service as never);
    controller.permissions();
    await controller.roles('archived');
    await controller.roles('active');
    await controller.roles(undefined);
    await controller.create({ name: 'x', description: 'x', permissions: [] });
    await controller.update('id', { name: 'x' });
    await controller.archive('id');
    await controller.restore('id');
    expect(service.list).toHaveBeenNthCalledWith(1, 'archived');
    expect(service.list).toHaveBeenNthCalledWith(2, 'active');
    expect(service.list).toHaveBeenNthCalledWith(3, undefined);
  });
});
