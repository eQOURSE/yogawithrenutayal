import request from 'supertest';
import { ErrorResponseSchema } from '../../src/core/errors/error-response';
import { createTestApp } from '../support/create-test-app';
import { mongoTestUri, uniqueDbName } from '../support/mongo';

describe('GET /v1/health/ready (foundation)', () => {
  it('returns 200 when the database answers a ping', async () => {
    const { app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName() },
    });
    try {
      const res = await request(app.getHttpServer()).get('/v1/health/ready').expect(200);
      expect(res.body).toEqual({ status: 'ok', checks: { mongo: 'up' } });
    } finally {
      await app.close();
      await dropDatabase();
    }
  });

  it('returns 503 in the error format when the database is unreachable', async () => {
    const { app } = await createTestApp({
      skipMigrations: true,
      config: {
        MONGODB_URI: 'mongodb://127.0.0.1:1/?directConnection=true',
        MONGODB_SERVER_SELECTION_TIMEOUT_MS: 300,
      },
    });
    try {
      const res = await request(app.getHttpServer()).get('/v1/health/ready').expect(503);
      expect(() => ErrorResponseSchema.parse(res.body)).not.toThrow();
      expect(res.body).toEqual({
        error: { code: 'NOT_READY', message: 'Service not ready', details: { mongo: 'down' } },
      });
    } finally {
      await app.close();
    }
  }, 15_000);

  it('keeps liveness independent of the database', async () => {
    const { app } = await createTestApp({
      skipMigrations: true,
      config: {
        MONGODB_URI: 'mongodb://127.0.0.1:1/?directConnection=true',
        MONGODB_SERVER_SELECTION_TIMEOUT_MS: 300,
      },
    });
    try {
      await request(app.getHttpServer()).get('/v1/health/live').expect(200);
    } finally {
      await app.close();
    }
  });
});
