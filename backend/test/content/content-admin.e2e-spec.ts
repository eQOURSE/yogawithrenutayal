import type { INestApplication } from '@nestjs/common';
import { ObjectId, type Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { FirebaseUserAdmin } from '../../src/platform/firebase/firebase-user-admin';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';

describe('Task 12 admin content (FR-129, FR-130, FR-131, FR-115)', () => {
  let testApp: TestApp;
  let app: INestApplication;
  let db: Db;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-15T00:00:00.000Z');
  const ownerUid = `content-owner-${new ObjectId().toHexString()}`;

  beforeAll(async () => {
    fake = new FakeIdentityVerifier();
    testApp = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('content-admin') },
      override: (builder) =>
        builder
          .overrideProvider(IdentityVerifier)
          .useValue(fake)
          .overrideProvider(Clock)
          .useValue(clock)
          .overrideProvider(FirebaseUserAdmin)
          .useValue({
            getUserByEmail: jest.fn(),
            getUserByPhoneNumber: jest.fn(),
            createUser: jest.fn(),
            updateUser: jest.fn(),
          }),
    });
    app = testApp.app;
    db = app.get<Db>(MONGO_DB);
    await db.collection('staff_accounts').insertOne({
      _id: new ObjectId(),
      firebaseUid: ownerUid,
      phoneNumber: '+919000000099',
      email: 'content-owner@example.test',
      displayName: 'Content Owner',
      status: 'active',
      isSuperAdmin: true,
      isOwner: true,
      roleIds: [],
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
  });

  afterAll(async () => {
    await app.close();
    await testApp.dropDatabase();
  });

  function registerToken(prefix: string, uid = ownerUid) {
    const token = `${prefix}-${new ObjectId().toHexString()}`;
    const now = clock.now();
    fake.register(token, {
      uid,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: now,
      issuedAt: now,
      expiresAt: new Date(now.getTime() + 3600000),
    });
    return token;
  }

  async function ownerSession() {
    const signIn = await request(app.getHttpServer())
      .post('/v1/admin/auth/sessions')
      .send({ idToken: registerToken('sign-in') })
      .expect(201);
    const cookie = signIn.headers['set-cookie']?.[0] ?? '';
    return {
      cookie,
      csrf: signIn.body.csrfToken as string,
      request: () => ({
        post: (path: string) => request(app.getHttpServer()).post(path).set('Cookie', cookie),
        patch: (path: string) => request(app.getHttpServer()).patch(path).set('Cookie', cookie),
        delete: (path: string) => request(app.getHttpServer()).delete(path).set('Cookie', cookie),
      }),
    };
  }

  function reauth() {
    return Promise.resolve(registerToken('reauth'));
  }

  it('FR-129 creates categories and runs the FAQ draft/publish/unpublish/archive lifecycle', async () => {
    const session = await ownerSession();
    const category = await session
      .request()
      .post('/v1/admin/faq-categories')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ name: ' Practice ', order: 1 })
      .expect(201);
    await session
      .request()
      .post('/v1/admin/faq-categories')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ name: 'practice', order: 2 })
      .expect(409);

    const faq = await session
      .request()
      .post('/v1/admin/faqs')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ categoryId: category.body.id, question: 'How do I start?', answer: 'Start slowly.', order: 1 })
      .expect(201);
    await session
      .request()
      .post(`/v1/admin/faqs/${faq.body.id}/publish`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
    const publicFaqs = await request(app.getHttpServer()).get('/v1/faqs').expect(200);
    expect(publicFaqs.body.categories[0].faqs[0].question).toBe('How do I start?');

    await session
      .request()
      .post(`/v1/admin/faqs/${faq.body.id}/unpublish`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
    expect((await request(app.getHttpServer()).get('/v1/faqs').expect(200)).body.categories).toEqual([]);
    await session
      .request()
      .post(`/v1/admin/faqs/${faq.body.id}/publish`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
    await session
      .request()
      .post(`/v1/admin/faq-categories/${category.body.id}/archive`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
    expect((await request(app.getHttpServer()).get('/v1/faqs').expect(200)).body.categories).toEqual([]);
    await session
      .request()
      .post(`/v1/admin/faq-categories/${category.body.id}/restore`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
  });

  it('FR-130 creates, edits and publishes immutable policy versions', async () => {
    const session = await ownerSession();
    const firstDraft = await session
      .request()
      .post('/v1/admin/policies/terms/drafts')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ fromCurrent: false })
      .expect(201);
    expect(firstDraft.body.version).toBe(1);
    await session
      .request()
      .patch('/v1/admin/policies/terms/drafts')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ title: 'Terms', body: '# Terms\nPlain Markdown' })
      .expect(200);
    await session
      .request()
      .post('/v1/admin/policies/terms/drafts/publish')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
    expect(
      (await request(app.getHttpServer()).get('/v1/policies/terms/current').expect(200)).body.version,
    ).toBe(1);

    const secondDraft = await session
      .request()
      .post('/v1/admin/policies/terms/drafts')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ fromCurrent: true })
      .expect(201);
    expect(secondDraft.body.version).toBe(2);
    await session
      .request()
      .post('/v1/admin/policies/terms/drafts')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ fromCurrent: false })
      .expect(409);
    await session
      .request()
      .post('/v1/admin/policies/terms/drafts/publish')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .expect(200);
    expect(
      (await request(app.getHttpServer()).get('/v1/policies/terms/current').expect(200)).body.version,
    ).toBe(2);
    expect(
      (await request(app.getHttpServer()).get('/v1/policies/terms/versions/1').expect(200)).body.body,
    ).toContain('# Terms');
    await request(app.getHttpServer()).patch('/v1/admin/policies/terms/versions/1').expect(404);
  });

  it('FR-130 requires fresh re-authentication and CSRF for policy publishing', async () => {
    const session = await ownerSession();
    await session
      .request()
      .post('/v1/admin/policies/privacy/drafts')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ fromCurrent: false })
      .expect(201);
    const missingReauth = await session
      .request()
      .post('/v1/admin/policies/privacy/drafts/publish')
      .set('X-CSRF-Token', session.csrf)
      .expect(401);
    expect(missingReauth.body.error.code).toBe('REAUTH_REQUIRED');
    await session
      .request()
      .post('/v1/admin/policies/privacy/drafts/publish')
      .set('X-Reauth-Token', await reauth())
      .expect(403);
  });

  it('FR-114/FR-128/FR-130 allows non-critical content mutations without re-authentication and ignores stray headers', async () => {
    const session = await ownerSession();
    const suffix = new ObjectId().toHexString().slice(-6);

    const category = await session
      .request()
      .post('/v1/admin/faq-categories')
      .set('X-CSRF-Token', session.csrf)
      .send({ name: `No Reauth ${suffix}`, order: 1 })
      .expect(201);
    await session
      .request()
      .patch(`/v1/admin/faq-categories/${category.body.id}`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', 'stray-header-is-ignored')
      .send({ order: 2 })
      .expect(200);

    const faq = await session
      .request()
      .post('/v1/admin/faqs')
      .set('X-CSRF-Token', session.csrf)
      .send({
        categoryId: category.body.id,
        question: `No reauth FAQ ${suffix}?`,
        answer: 'Answer',
        order: 1,
      })
      .expect(201);
    await session
      .request()
      .patch(`/v1/admin/faqs/${faq.body.id}`)
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', 'stray-header-is-ignored')
      .send({ answer: 'Updated answer' })
      .expect(200);
    await session
      .request()
      .post(`/v1/admin/faqs/${faq.body.id}/publish`)
      .set('X-CSRF-Token', session.csrf)
      .expect(200);
    await session
      .request()
      .post(`/v1/admin/faqs/${faq.body.id}/unpublish`)
      .set('X-CSRF-Token', session.csrf)
      .expect(200);
    await session
      .request()
      .post(`/v1/admin/faqs/${faq.body.id}/archive`)
      .set('X-CSRF-Token', session.csrf)
      .expect(200);
    await session
      .request()
      .post(`/v1/admin/faq-categories/${category.body.id}/archive`)
      .set('X-CSRF-Token', session.csrf)
      .expect(200);
    await session
      .request()
      .post(`/v1/admin/faq-categories/${category.body.id}/restore`)
      .set('X-CSRF-Token', session.csrf)
      .expect(200);

    const draft = await session
      .request()
      .post(`/v1/admin/policies/refund/drafts`)
      .set('X-CSRF-Token', session.csrf)
      .send({ fromCurrent: false })
      .expect(201);
    await session
      .request()
      .patch('/v1/admin/policies/refund/drafts')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', 'stray-header-is-ignored')
      .send({ title: `Refund ${suffix}`, body: 'Draft body' })
      .expect(200);
    expect(draft.body.status).toBe('draft');
    await session
      .request()
      .delete('/v1/admin/policies/refund/drafts')
      .set('X-CSRF-Token', session.csrf)
      .expect(200);
  });

  it('FR-115 rolls back content and audit when the chain head is missing and never stores text in metadata', async () => {
    const session = await ownerSession();
    await db.collection<{ _id: string }>('audit_chain').deleteOne({ _id: 'head' });
    await session
      .request()
      .post('/v1/admin/faq-categories')
      .set('X-CSRF-Token', session.csrf)
      .set('X-Reauth-Token', await reauth())
      .send({ name: 'Rolled back', order: 9 })
      .expect(503);
    expect(await db.collection('faq_categories').findOne({ name: 'Rolled back' })).toBeNull();
    expect(JSON.stringify(await db.collection('audit_events').find().toArray())).not.toContain('Rolled back');
    await db.collection<{ _id: string; seq: number; hash: string }>('audit_chain').insertOne({
      _id: 'head',
      seq: 0,
      hash: '0'.repeat(64),
    });
  });
});
