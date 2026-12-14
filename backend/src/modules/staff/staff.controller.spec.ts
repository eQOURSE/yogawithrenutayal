import { StaffAuthController, StaffController } from './staff.controller';

describe('Staff controllers (FR-110, FR-111)', () => {
  it('delegates sign-out and me', async () => {
    const service = {
      signOut: jest.fn().mockResolvedValue(undefined),
      me: jest.fn().mockResolvedValue({ staff: {}, csrfToken: 'csrf', session: {} }),
    };
    const auth = new StaffAuthController(service as never);
    await auth.signOut({ staff: { staffId: 'id' } } as never, {} as never);
    const repository = { findById: jest.fn().mockResolvedValue({ isSuperAdmin: true, roleIds: [] }) };
    const access = { effectivePermissions: jest.fn().mockResolvedValue(['roles.manage']) };
    const controller = new StaffController(service as never, repository as never, access as never);
    await controller.me({ staff: { staffId: '507f1f77bcf86cd799439011' } } as never);
    expect(service.signOut).toHaveBeenCalled();
    expect(access.effectivePermissions).toHaveBeenCalled();
  });
});
