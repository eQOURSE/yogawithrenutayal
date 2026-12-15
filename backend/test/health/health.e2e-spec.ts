import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { createTestApp } from '../support/create-test-app';

describe('Health (foundation)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  const clock = new FixedClock('2026-12-10T00:30:00.000Z');

  beforeAll(async () => {
    ({ app, dropDatabase } = await createTestApp({
      override: (b) => b.overrideProvider(Clock).useValue(clock),
    }));
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('GET /v1/health/live returns 200 with status ok and the injected server time', async () => {
    const res = await request(app.getHttpServer()).get('/v1/health/live').expect(200);
    expect(res.body).toEqual({ status: 'ok', serverTime: '2026-12-10T00:30:00.000Z' });
  });

  it('unversioned /health/live is not routed', async () => {
    await request(app.getHttpServer()).get('/health/live').expect(404);
  });
});
