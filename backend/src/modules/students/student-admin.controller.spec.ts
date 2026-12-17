import { ObjectId } from 'mongodb';
import { StudentAdminController } from './student-admin.controller';

describe('StudentAdminController (FR-112, FR-115)', () => {
  it('FR-112 applies audit detail access for super admins and audit readers', async () => {
    const service = { detail: jest.fn().mockResolvedValue({ id: 'student' }) };
    const staff = { findById: jest.fn().mockResolvedValue({ _id: new ObjectId() }) };
    const access = { effectivePermissions: jest.fn().mockResolvedValue(['audit.read']) };
    const controller = new StudentAdminController(service as never, staff as never, access as never);
    await controller.detail(new ObjectId().toHexString(), {
      staff: { staffId: new ObjectId().toHexString(), isSuperAdmin: true } as never,
    });
    await controller.detail(new ObjectId().toHexString(), {
      staff: { staffId: new ObjectId().toHexString(), isSuperAdmin: false } as never,
    });
    expect(service.detail).toHaveBeenNthCalledWith(1, expect.any(String), true);
    expect(service.detail).toHaveBeenNthCalledWith(2, expect.any(String), true);
  });
});
