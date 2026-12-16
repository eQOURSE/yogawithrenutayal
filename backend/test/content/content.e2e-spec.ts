import type { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { mongoTestUri, uniqueDbName } from '../support/mongo';

describe('Task 12 FAQs and policies (FR-128, FR-129, FR-130, FR-131)', () => {
  let testApp: TestApp;
  let app: INestApplication;

  beforeAll(async () => {
    testApp = await createTestApp({
      config: {
        MONGODB_URI: mongoTestUri(),
        MONGODB_DB: uniqueDbName('content-public'),
        TRUST_PROXY_HOPS: 1,
      },
    });
    app = testApp.app;
  });

  afterAll(async () => {
    await app.close();
    await testApp.dropDatabase();
  });

  it('FR-128 serves grouped FAQs with public caching', async () => {
    const response = await request(app.getHttpServer()).get('/v1/faqs').expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=300');
    expect(response.body).toEqual({ categories: [] });
  });

  it('FR-130 lists current policy versions with public caching', async () => {
    const response = await request(app.getHttpServer()).get('/v1/policies/current').expect(200);
    expect(response.headers['cache-control']).toBe('public, max-age=300');
    expect(response.body).toEqual({ items: [] });
  });

  it('FR-130 validates policy type and version and reports missing policies', async () => {
    await request(app.getHttpServer()).get('/v1/policies/not-a-policy/current').expect(400);
    await request(app.getHttpServer()).get('/v1/policies/terms/versions/not-a-number').expect(400);
    const missing = await request(app.getHttpServer()).get('/v1/policies/terms/current').expect(404);
    expect(missing.body.error.code).toBe('POLICY_NOT_FOUND');
  });

  it('FR-129 applies the public route-group rate limit', async () => {
    const clientIp = '10.0.0.99';
    for (let index = 0; index < 60; index += 1)
      await request(app.getHttpServer()).get('/v1/faqs').set('X-Forwarded-For', clientIp).expect(200);
    await request(app.getHttpServer()).get('/v1/faqs').set('X-Forwarded-For', clientIp).expect(429);
  });

  it.each([
    ['GET', '/v1/admin/faq-categories'],
    ['POST', '/v1/admin/faq-categories'],
    ['GET', '/v1/admin/faqs'],
    ['POST', '/v1/admin/faqs'],
    ['GET', '/v1/admin/policies'],
    ['POST', '/v1/admin/policies/terms/drafts'],
  ])('FR-129/FR-130 requires a session for %s %s', async (method, path) => {
    const response = await request(app.getHttpServer())[method.toLowerCase() as 'get' | 'post'](path);
    expect(response.status).toBe(401);
  });
});
