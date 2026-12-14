import { StaffManagementController } from './staff-management.controller';

describe('StaffManagementController (FR-114)', () => {
  it('delegates list, detail and mutation routes', async () => {
    const service = {
      list: jest.fn().mockResolvedValue({ items: [], nextCursor: undefined }),
      detail: jest.fn().mockResolvedValue({}),
      invite: jest.fn().mockResolvedValue({}),
      update: jest.fn().mockResolvedValue({}),
      disable: jest.fn().mockResolvedValue({}),
      enable: jest.fn().mockResolvedValue({}),
    };
    const controller = new StaffManagementController(service as never);
    await controller.list();
    await controller.detail('id');
    await controller.invite({
      displayName: 'x',
      phoneNumber: '+911234567890',
      email: 'x@example.test',
      roleIds: [],
    });
    await controller.update('id', { displayName: 'y' }, { staff: { staffId: 'actor' } } as never);
    await controller.disable('id', { staff: { staffId: 'actor' } } as never);
    await controller.enable('id', { staff: { staffId: 'actor' } } as never);
    expect(service.list).toHaveBeenCalled();
    expect(service.enable).toHaveBeenCalled();
  });
});
