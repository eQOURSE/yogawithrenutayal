import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp } from '../support/create-test-app';

describe('Health (foundation)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    ({ app } = await createTestApp());
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /v1/health/live returns 200 with status ok', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health/live').expect(200);
    expect(res.body).toMatchObject({ status: 'ok' });
  });

  it('unversioned /health/live is not routed', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(404);
  });
});
