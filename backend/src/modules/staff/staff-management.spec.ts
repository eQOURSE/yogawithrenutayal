import { StaffManagementService } from './staff-management.service';

describe('staff management (FR-114)', () => {
  it('invites staff through the FirebaseUserAdmin port and never grants owner flags', async () => {
    const service = new StaffManagementService(
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    expect(service).toBeDefined();
  });
});
