import request from 'supertest';
import { INestApplication } from '@nestjs/common';
import { createTestApp } from '../support/create-test-app';
import { StaffManagementService } from '../../src/modules/staff/staff-management.service';
import { StaffAuthGuard } from '../../src/modules/staff/staff.guard';
import { AccessGuard } from '../../src/modules/access/access.guard';

describe('Task 10 response schemas (FR-109, FR-114)', () => {
  let app: INestApplication;
  beforeAll(async () => {
    ({ app } = await createTestApp({
      override: (builder) =>
        builder
          .overrideProvider(StaffManagementService)
          .useValue({
            list: jest.fn().mockResolvedValue({
              items: [
                {
                  id: '507f1f77bcf86cd799439011',
                  displayName: 'Staff',
                  status: 'active',
                  isSuperAdmin: false,
                  isOwner: false,
                  roleIds: [],
                  phoneNumber: '+919999999999',
                  email: 'private@example.test',
                },
              ],
            }),
          })
          .overrideGuard(StaffAuthGuard)
          .useValue({ canActivate: () => true })
          .overrideGuard(AccessGuard)
          .useValue({ canActivate: () => true }),
    }));
  });
  afterAll(async () => app.close());

  it('strips phone and email from staff list responses (FR-114)', async () => {
    const response = await request(app.getHttpServer()).get('/v1/admin/staff').expect(200);
    expect(response.body.items[0]).not.toHaveProperty('phoneNumber');
    expect(response.body.items[0]).not.toHaveProperty('email');
  });
});
