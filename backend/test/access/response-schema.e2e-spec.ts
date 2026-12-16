import request from 'supertest';
import { Controller, Get, INestApplication } from '@nestjs/common';
import { ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { createTestApp } from '../support/create-test-app';
import {
  StaffListResponseDto,
  StaffListResponseSchema,
} from '../../src/modules/staff/staff-management.controller';
import { PublicRoute } from '../../src/modules/access/access.decorators';

@Controller('schema-probe')
class SchemaProbeController {
  @Get()
  @PublicRoute()
  @ZodResponse({ status: 200, type: StaffListResponseDto })
  list(): z.infer<typeof StaffListResponseSchema> {
    return {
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
    } as unknown as z.infer<typeof StaffListResponseSchema>;
  }
}

describe('Task 10 response schemas (FR-109, FR-114)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  beforeAll(async () => {
    ({ app, dropDatabase } = await createTestApp({ controllers: [SchemaProbeController] }));
  });
  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('strips phone and email from staff list responses (FR-114)', async () => {
    const response = await request(app.getHttpServer()).get('/v1/schema-probe').expect(200);
    expect(response.body.items[0]).not.toHaveProperty('phoneNumber');
    expect(response.body.items[0]).not.toHaveProperty('email');
  });
});
