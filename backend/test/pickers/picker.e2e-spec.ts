import { ObjectId, type Db } from 'mongodb';
import request from 'supertest';
import { buildOpenApiDocument } from '../../src/app/openapi';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';

describe('Task 25a picker endpoints', () => {
  const clock = new FixedClock('2026-12-28T05:30:00.000Z');
  const identity = new FakeIdentityVerifier();
  let testApp: TestApp;
  let db: Db;
  let scheduleCookie: string;
  let freeVideoCookie: string;
  let categoryId: ObjectId;
  let difficultyId: ObjectId;
  const server = () => request(testApp.app.getHttpServer());

  async function signIn(uid: string, permission: 'premieres.schedule' | 'free-videos.manage') {
    const roleId = new ObjectId();
    const now = clock.now();
    await db.collection('roles').insertOne({
      _id: roleId,
      name: `${permission} role`,
      nameKey: permission,
      description: 'Picker test role',
      permissions: [permission],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('staff_accounts').insertOne({
      _id: new ObjectId(),
      firebaseUid: uid,
      phoneNumber: `+919000000${permission === 'premieres.schedule' ? '081' : '082'}`,
      displayName: uid,
      status: 'active',
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [roleId],
      createdAt: now,
      updatedAt: now,
    });
    identity.register(uid, {
      uid,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: now,
      issuedAt: now,
      expiresAt: new Date('2026-12-29T00:00:00.000Z'),
    });
    const response = await server().post('/v1/admin/auth/sessions').send({ idToken: uid }).expect(201);
    return response.headers['set-cookie']?.[0] ?? '';
  }

  beforeAll(async () => {
    testApp = await createTestApp({
      override: (builder) =>
        builder.overrideProvider(IdentityVerifier).useValue(identity).overrideProvider(Clock).useValue(clock),
    });
    db = testApp.app.get<Db>(MONGO_DB);
    scheduleCookie = await signIn('picker-schedule', 'premieres.schedule');
    freeVideoCookie = await signIn('picker-free-video', 'free-videos.manage');

    categoryId = new ObjectId();
    difficultyId = new ObjectId();
    const now = clock.now();
    await db.collection('video_categories').insertOne({
      _id: categoryId,
      name: 'Hatha',
      nameKey: 'hatha',
      order: 2,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('video_categories').insertMany([
      {
        _id: new ObjectId(),
        name: 'Beginner',
        nameKey: 'beginner',
        order: 1,
        status: 'active',
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: new ObjectId(),
        name: 'Hidden',
        nameKey: 'hidden',
        order: 0,
        status: 'inactive',
        createdAt: now,
        updatedAt: now,
      },
    ]);
    await db.collection('difficulty_levels').insertOne({
      _id: difficultyId,
      name: 'Beginner',
      nameKey: 'beginner',
      order: 1,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    const createdBy = new ObjectId();
    await db.collection('media_assets').insertMany([
      ...['Alpha Flow', 'Beta Flow', 'Gamma Flow'].map((title, index) => ({
        _id: new ObjectId(),
        title,
        description: 'Not returned by the picker',
        categoryId,
        difficultyId,
        instructorName: 'Instructor',
        processingStatus: 'ready',
        durationSeconds: 300 + index,
        createdAt: new Date(now.getTime() + index * 1000),
        updatedAt: now,
        createdBy,
      })),
      {
        _id: new ObjectId(),
        title: 'Awaiting Upload',
        description: '',
        categoryId,
        difficultyId,
        instructorName: 'Instructor',
        processingStatus: 'awaiting_upload',
        createdAt: new Date(now.getTime() + 4000),
        updatedAt: now,
        createdBy,
      },
      {
        _id: new ObjectId(),
        title: 'Failed Upload',
        description: '',
        categoryId,
        difficultyId,
        instructorName: 'Instructor',
        processingStatus: 'failed',
        createdAt: new Date(now.getTime() + 5000),
        updatedAt: now,
        createdBy,
      },
      {
        _id: new ObjectId(),
        title: 'Deleted Ready',
        description: '',
        categoryId,
        difficultyId,
        instructorName: 'Instructor',
        processingStatus: 'ready',
        deletedAt: now,
        createdAt: new Date(now.getTime() + 6000),
        updatedAt: now,
        createdBy,
      },
    ]);
  });

  afterAll(async () => {
    await testApp?.app.close();
    await testApp?.dropDatabase();
  });

  it('FR-096 and FR-098 returns only ready, non-deleted media with references and cursor paging', async () => {
    type MediaOptionsBody = { items: Array<{ title: string }>; nextCursor?: string };
    const before = await db.collection('audit_events').countDocuments();
    const first = await server()
      .get('/v1/admin/premieres/media-options')
      .set('Cookie', scheduleCookie)
      .query({ limit: 2 })
      .expect(200);
    const firstBody = first.body as MediaOptionsBody;
    expect(firstBody.items.map((item) => item.title)).toEqual(['Gamma Flow', 'Beta Flow']);
    expect(firstBody.items[0]).toEqual(
      expect.objectContaining({
        category: { id: categoryId.toHexString(), name: 'Hatha' },
        difficulty: { id: difficultyId.toHexString(), name: 'Beginner' },
        instructorName: 'Instructor',
        durationSeconds: 302,
      }),
    );
    expect(first.body.items[0]).not.toHaveProperty('description');
    const second = await server()
      .get('/v1/admin/premieres/media-options')
      .set('Cookie', scheduleCookie)
      .query({ limit: 2, cursor: firstBody.nextCursor })
      .expect(200);
    const secondBody = second.body as MediaOptionsBody;
    expect(secondBody.items.map((item) => item.title)).toEqual(['Alpha Flow']);
    expect(secondBody.nextCursor).toBeUndefined();
    await server()
      .get('/v1/admin/premieres/media-options')
      .set('Cookie', scheduleCookie)
      .query({ q: 'beta' })
      .expect(200)
      .then((response) =>
        expect((response.body as MediaOptionsBody).items.map((item) => item.title)).toEqual(['Beta Flow']),
      );
    expect(await db.collection('audit_events').countDocuments()).toBe(before);
  });

  it('FR-028 returns only active categories ordered by order then name', async () => {
    const before = await db.collection('audit_events').countDocuments();
    const response = await server()
      .get('/v1/admin/free-videos/categories')
      .set('Cookie', freeVideoCookie)
      .expect(200);
    expect(response.body).toEqual([
      expect.objectContaining({ name: 'Beginner' }),
      expect.objectContaining({ name: 'Hatha' }),
    ]);
    expect(response.body).not.toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Hidden' })]));
    expect(await db.collection('audit_events').countDocuments()).toBe(before);
  });

  it('FR-096 and FR-028 enforces permission-only access and rejects anonymous requests', async () => {
    await server().get('/v1/admin/premieres/media-options').set('Cookie', freeVideoCookie).expect(403);
    await server().get('/v1/admin/media').set('Cookie', scheduleCookie).expect(403);
    await server().get('/v1/admin/free-videos/categories').set('Cookie', scheduleCookie).expect(403);
    await server().get('/v1/admin/video-categories').set('Cookie', freeVideoCookie).expect(403);
    await server().get('/v1/admin/premieres/media-options').expect(401);
    await server().get('/v1/admin/free-videos/categories').expect(401);
  });

  it('FR-096 and FR-028 rejects unknown query parameters without writes and documents both routes', async () => {
    const before = await db.collection('audit_events').countDocuments();
    await server()
      .get('/v1/admin/premieres/media-options')
      .set('Cookie', scheduleCookie)
      .query({ extra: 'x' })
      .expect(400);
    await server()
      .get('/v1/admin/free-videos/categories')
      .set('Cookie', freeVideoCookie)
      .query({ extra: 'x' })
      .expect(400);
    expect(await db.collection('audit_events').countDocuments()).toBe(before);
    const document = buildOpenApiDocument(testApp.app);
    expect(document.paths['/v1/admin/premieres/media-options']?.get).toBeDefined();
    expect(document.paths['/v1/admin/free-videos/categories']?.get).toBeDefined();
  });
});
