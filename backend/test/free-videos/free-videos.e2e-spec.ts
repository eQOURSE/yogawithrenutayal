import { ObjectId, type Db, type Document } from 'mongodb';
import request from 'supertest';
import { readFileSync } from 'node:fs';
import { seedFreeVideos } from '../../scripts/dev/seed-free-videos';
import { buildOpenApiDocument, serializeOpenApi } from '../../src/app/openapi';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MIGRATIONS } from '../../src/core/database/migrations';
import { MigrationRunner } from '../../src/core/database/migrations/migration-runner';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { APP_CONFIG } from '../../src/core/config/config.tokens';
import type { AppConfig } from '../../src/core/config/config.schema';
import { AuditService } from '../../src/modules/audit/audit.service';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { MediaRepository } from '../../src/modules/media/media.repository';
import { MediaService } from '../../src/modules/media/media.service';
import { YOUTUBE_METADATA_CLIENT } from '../../src/platform/youtube/youtube-metadata-client';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';

const staffPath = '/v1/admin/free-videos';
const studentPath = '/v1/free-videos';
const categoriesPath = '/v1/admin/video-categories';
const instant = '2026-12-25T05:30:00.000Z';
const videoId = 'xYz123ab_-Q';
const lookupPath = `${staffPath}/lookup`;
const preview = {
  youtubeVideoId: videoId,
  title: 'Preview title',
  description: 'Preview description',
  durationSeconds: 63,
};

function barrier() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, release };
}

function errorCode(status: number, code: string) {
  return (response: request.Response) => {
    expect(response.status).toBe(status);
    expect(response.body.error.code).toBe(code);
  };
}

describe('Task 25 free-video catalogue', () => {
  const clock = new FixedClock(instant);
  const identity = new FakeIdentityVerifier();
  const studentId = new ObjectId();
  const ownerId = new ObjectId();
  const categoryId = new ObjectId();
  const otherCategory = new ObjectId();
  const lookup = jest.fn(() => Promise.resolve(preview));
  let app: TestApp;
  let db: Db;
  let owner: { cookie: string; csrf: string };
  let viewer: { cookie: string; csrf: string };
  let studentSession: string;
  let reauth = 0;

  const server = () => request(app.app.getHttpServer());
  const collection = () =>
    db.collection<Document & { youtubeVideoId: string; categoryId: ObjectId }>('free_videos');
  const category = () => db.collection('video_categories');
  const events = () =>
    db
      .collection<{
        action: string;
        seq: number;
        metadata: Record<string, string>;
        target: unknown;
        actor: unknown;
      }>('audit_events')
      .find({ action: /^free_video\./ })
      .sort({ seq: 1 })
      .toArray();
  const input = (id = videoId) => ({
    youtubeUrl: `https://youtu.be/${id}`,
    title: 'A free yoga lesson',
    description: 'Practice breathing',
    categoryId: categoryId.toHexString(),
  });
  const staff = (method: 'get' | 'post' | 'patch' | 'delete', path: string, session = owner) =>
    server()[method](path).set('Cookie', session.cookie).set('X-CSRF-Token', session.csrf);
  const student = (path: string, method: 'get' | 'post' = 'get') =>
    server()
      [method](path)
      .set('Authorization', `Bearer ${studentSession}`)
      .set('X-Firebase-Token', 'catalogue-student');

  function register(uid: string, phoneNumber: string, token = uid) {
    identity.register(token, {
      uid,
      phoneNumber,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date('2026-12-26T00:00:00.000Z'),
    });
  }

  function remove(id: string) {
    const token = `catalogue-reauth-${++reauth}`;
    register('catalogue-owner', '+919000000071', token);
    return staff('delete', `${staffPath}/${id}`).set('X-Reauth-Token', token);
  }

  async function snapshot() {
    const collections = await db.listCollections({}, { nameOnly: true }).toArray();
    return Object.fromEntries(
      await Promise.all(
        collections.map(
          async ({ name }) => [name, await db.collection(name).find().sort({ _id: 1 }).toArray()] as const,
        ),
      ),
    );
  }

  async function fixture(overrides: Record<string, unknown> = {}) {
    const _id = new ObjectId();
    await collection().insertOne({
      _id,
      youtubeVideoId: videoId,
      title: 'Published yoga lesson',
      description: 'Practice breathing',
      categoryId,
      status: 'published',
      publishedAt: clock.now(),
      createdAt: clock.now(),
      createdBy: ownerId,
      updatedAt: clock.now(),
      updatedBy: ownerId,
      ...overrides,
    });
    return _id.toHexString();
  }

  beforeAll(async () => {
    app = await createTestApp({
      config: { YOUTUBE_API_KEY: 'test-catalogue-key' },
      override: (builder) =>
        builder
          .overrideProvider(Clock)
          .useValue(clock)
          .overrideProvider(IdentityVerifier)
          .useValue(identity)
          .overrideProvider(YOUTUBE_METADATA_CLIENT)
          .useValue({ lookup }),
    });
    db = app.app.get<Db>(MONGO_DB);
    async function signIn(uid: string, phoneNumber: string, isOwner: boolean) {
      await db.collection('staff_accounts').insertOne({
        _id: isOwner ? ownerId : new ObjectId(),
        firebaseUid: uid,
        phoneNumber,
        displayName: uid,
        status: 'active',
        isSuperAdmin: isOwner,
        isOwner,
        roleIds: [],
        createdAt: clock.now(),
        updatedAt: clock.now(),
      });
      register(uid, phoneNumber);
      const response = await server().post('/v1/admin/auth/sessions').send({ idToken: uid }).expect(201);
      return { cookie: response.headers['set-cookie']?.[0] ?? '', csrf: response.body.csrfToken as string };
    }
    owner = await signIn('catalogue-owner', '+919000000071', true);
    viewer = await signIn('catalogue-viewer', '+919000000072', false);
    register('catalogue-student', '+919000000073');
    await db.collection('student_accounts').insertOne({
      _id: studentId,
      firebaseUid: 'catalogue-student',
      phoneNumber: '+919000000073',
      fullName: 'Catalogue Student',
      email: 'catalogue@example.test',
      dateOfBirth: '2000-01-01',
      gender: 'other',
      status: 'active',
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    const login = await server()
      .post('/v1/auth/student/sessions')
      .send({ idToken: 'catalogue-student', deviceId: 'catalogue-test' })
      .expect(201);
    studentSession = login.body.sessionToken as string;
  });

  beforeEach(async () => {
    clock.set(instant);
    await collection().deleteMany({});
    await category().deleteMany({});
    await category().insertMany([
      {
        _id: categoryId,
        name: 'Hatha',
        nameKey: 'hatha',
        order: 2,
        status: 'active',
        createdAt: clock.now(),
        updatedAt: clock.now(),
      },
      {
        _id: otherCategory,
        name: 'Vinyasa',
        nameKey: 'vinyasa',
        order: 1,
        status: 'active',
        createdAt: clock.now(),
        updatedAt: clock.now(),
      },
    ]);
    await db.collection('student_accounts').updateOne({ _id: studentId }, { $set: { status: 'active' } });
  });

  afterAll(async () => {
    await app?.app.close();
    await app?.dropDatabase();
  });

  it.each([
    `https://youtube.com/watch?v=${videoId}&t=1`,
    `https://www.youtube.com/watch?v=${videoId}`,
    `https://m.youtube.com/watch?v=${videoId}`,
    `https://youtu.be/${videoId}`,
    `https://www.youtube.com/shorts/${videoId}`,
    `https://youtube.com/embed/${videoId}`,
  ])('FR-028 extracts the same id from %s without calling YouTube', async (youtubeUrl) => {
    const response = await staff('post', staffPath).send({ ...input(), youtubeUrl });
    expect(response.status).toBe(201);
    expect(response.body.youtubeVideoId).toBe(videoId);
    expect(await collection().findOne({ youtubeVideoId: videoId })).not.toHaveProperty('youtubeUrl');
    expect(lookup).not.toHaveBeenCalled();
  });

  it.each([
    `https://youtube.com.invalid/watch?v=${videoId}`,
    `http://youtu.be/${videoId}`,
    'https://youtube.com/watch',
    'https://youtu.be/short',
    `https://youtu.be/${videoId}/more`,
    `https://youtube.com/embed/${videoId}/more`,
  ])('FR-028 rejects invalid YouTube link %s', async (youtubeUrl) => {
    await staff('post', staffPath)
      .send({ ...input(), youtubeUrl })
      .expect(errorCode(422, 'YOUTUBE_URL_INVALID'));
  });

  it('FR-028 previews via the fake port without catalogue or audit writes', async () => {
    const before = await snapshot();
    const { youtubeUrl } = input();
    const result = await staff('post', lookupPath).send({ youtubeUrl });
    expect(result.status).toBe(200);
    expect(result.body).toEqual(preview);
    expect(lookup).toHaveBeenCalledWith(videoId);
    expect(await snapshot()).toEqual(before);
  });

  it('FR-028 lookup without a key returns 503 before calling the adapter', async () => {
    const config = app.app.get<AppConfig>(APP_CONFIG);
    const key = config.YOUTUBE_API_KEY;
    config.YOUTUBE_API_KEY = undefined;
    try {
      await staff('post', lookupPath)
        .send({ youtubeUrl: input().youtubeUrl })
        .expect(errorCode(503, 'YOUTUBE_LOOKUP_UNAVAILABLE'));
      expect(lookup).not.toHaveBeenCalled();
      await staff('post', staffPath).send(input()).expect(201);
    } finally {
      config.YOUTUBE_API_KEY = key;
    }
  });

  it('FR-099, FR-027 and FR-115 create, edit, change publication state and delete with one audit per change', async () => {
    const offset = (await events()).length;
    const created = await staff('post', staffPath).send(input()).expect(201);
    const id = created.body.id as string;
    const path = `${staffPath}/${id}`;
    expect(created.body.status).toBe('unpublished');
    expect((await staff('get', path).expect(200)).body.description).toBe(input().description);
    const patch = {
      title: ' Revised\u0000 lesson ',
      description: ' # New\n\ttext\r ',
      categoryId: otherCategory.toHexString(),
      durationSeconds: 45,
    };
    const edited = await staff('patch', path).send(patch).expect(200);
    expect(edited.body).toMatchObject({
      title: 'Revised lesson',
      description: '# New\n\ttext',
      durationSeconds: 45,
    });
    expect(edited.body.categoryId ?? edited.body.category.id).toBe(otherCategory.toHexString());
    const beforeNoop = await collection().findOne({ _id: new ObjectId(id) });
    clock.set('2026-12-25T05:31:00.000Z');
    await staff('patch', path).send(patch).expect(200);
    expect(await collection().findOne({ _id: new ObjectId(id) })).toEqual(beforeNoop);
    const first = await staff('post', `${path}/publish`).expect(200);
    expect(first.body).toMatchObject({ status: 'published', publishedAt: clock.now().toISOString() });
    clock.set('2026-12-25T05:32:00.000Z');
    expect((await staff('post', `${path}/publish`).expect(200)).body).toEqual(first.body);
    expect((await staff('post', `${path}/unpublish`).expect(200)).body.status).toBe('unpublished');
    await staff('post', `${path}/unpublish`).expect(200);
    expect((await staff('post', `${path}/publish`).expect(200)).body.publishedAt).toBe(
      clock.now().toISOString(),
    );
    await staff('delete', path).expect(401);
    await remove(id).expect(204);
    await remove(id).expect(errorCode(404, 'NOT_FOUND'));
    expect(await collection().findOne({ _id: new ObjectId(id) })).toBeNull();
    const audit = (await events()).slice(offset);
    expect(audit.map((entry) => entry.action)).toEqual([
      'free_video.create',
      'free_video.update',
      'free_video.publish',
      'free_video.unpublish',
      'free_video.publish',
      'free_video.delete',
    ]);
    for (const [index, entry] of audit.entries()) {
      expect(entry.target).toEqual({ type: 'free_video', id });
      expect(entry.metadata.categoryId).toBe(
        index === 0 ? categoryId.toHexString() : otherCategory.toHexString(),
      );
      expect(entry.metadata.youtubeVideoId).toBe(index === 0 || index === 5 ? videoId : undefined);
      expect(
        Object.keys(entry.metadata).filter(
          (key) => !['categoryId', 'youtubeVideoId', 'freeVideoId', 'changedFields'].includes(key),
        ),
      ).toEqual([]);
    }
    expect((audit[1]!.metadata.changedFields as string).split(',').sort()).toEqual([
      'categoryId',
      'description',
      'durationSeconds',
      'title',
    ]);
    await staff('post', staffPath).send(input()).expect(201);
    expect(app.logs.text()).not.toMatch(/Revised lesson|Practice breathing|test-catalogue-key/);
  });

  it('FR-028 and FR-033 require active categories and unique ids while preserving existing free videos', async () => {
    await staff('post', staffPath)
      .send({ ...input(), categoryId: new ObjectId().toHexString() })
      .expect(errorCode(422, 'CATEGORY_NOT_FOUND'));
    const id = await fixture();
    await staff('post', staffPath).send(input()).expect(errorCode(409, 'FREE_VIDEO_DUPLICATE'));
    await staff('post', `${categoriesPath}/${categoryId.toHexString()}/deactivate`).expect(200);
    await staff('post', staffPath).send(input('yZz123ab_-Q')).expect(errorCode(422, 'CATEGORY_NOT_FOUND'));
    await db
      .collection('media_assets')
      .insertOne({ title: 'Paid library content', categoryId, createdAt: clock.now() });
    try {
      const { body } = await student(studentPath).expect(200);
      expect(body.items).toEqual([
        {
          id,
          youtubeVideoId: videoId,
          title: 'Published yoga lesson',
          category: { id: categoryId.toHexString(), name: 'Hatha' },
        },
      ]);
      expect((await student(`${studentPath}/categories`).expect(200)).body).toEqual([]);
      await student(`${studentPath}/${id}`).expect(200);
    } finally {
      await db.collection('media_assets').deleteOne({ title: 'Paid library content' });
    }
  });

  it('FR-028 serializes category deactivation against a real free-video creation transaction', async () => {
    const repo = app.app.get(MediaRepository);
    const original = repo.lockActiveTaxonomy.bind(repo);
    const entered = barrier();
    const resume = barrier();
    const hook = jest.spyOn(repo, 'lockActiveTaxonomy').mockImplementationOnce(async (...args) => {
      expect(args[2].inTransaction()).toBe(true);
      expect((await repo.findTaxonomy(...args))?.status).toBe('active');
      entered.release();
      await resume.promise;
      return original(...args);
    });
    const creating = staff('post', staffPath)
      .send(input())
      .then((response) => response);
    try {
      expect(
        await Promise.race([
          entered.promise.then(() => 'locked'),
          creating.then((response) => response.status),
        ]),
      ).toBe('locked');
      await staff('post', `${categoriesPath}/${categoryId.toHexString()}/deactivate`).expect(200);
      resume.release();
      errorCode(422, 'CATEGORY_NOT_FOUND')(await creating);
      expect(await collection().countDocuments({ categoryId })).toBe(0);
    } finally {
      resume.release();
      await creating;
      hook.mockRestore();
    }
  });

  it('FR-028 and FR-029 text-search both fields and keep a stable newest-first cursor through republishing', async () => {
    const oldest = await fixture({
      title: 'Balance practice',
      createdAt: new Date('2026-12-24T00:00:00.000Z'),
    });
    const middle = await fixture({
      youtubeVideoId: 'devPlace001',
      title: 'Yoga lesson',
      description: 'Find balance',
    });
    const newest = await fixture({ youtubeVideoId: 'devPlace002', title: 'Balance sequence' });
    await fixture({
      youtubeVideoId: 'devPlace003',
      title: 'Balance other category',
      categoryId: otherCategory,
    });
    await fixture({ youtubeVideoId: 'devPlace004', title: 'Different lesson' });
    await staff('post', `${staffPath}/${oldest}/unpublish`).expect(200);
    clock.set('2026-12-25T05:31:00.000Z');
    await staff('post', `${staffPath}/${oldest}/publish`).expect(200);
    for (const [path, fetch] of [
      [studentPath, student],
      [staffPath, (p: string) => staff('get', p)],
    ] as const) {
      const pathWithQuery = `${path}?q=balance&categoryId=${categoryId.toHexString()}&limit=1`;
      let cursor: string | undefined;
      for (const expected of [newest, middle, oldest]) {
        const response = await fetch(
          cursor ? `${pathWithQuery}&cursor=${encodeURIComponent(cursor)}` : pathWithQuery,
        ).expect(200);
        expect((response.body.items as { id: string }[]).map((item) => item.id)).toEqual([expected]);
        expect(response.body.items[0]).not.toHaveProperty('description');
        cursor = response.body.nextCursor as string | undefined;
      }
      expect(cursor ?? null).toBeNull();
    }
  });

  it('FR-026 admits students denied entitlement and exposes only published free videos', async () => {
    const visible = await fixture();
    const hidden = await fixture({ youtubeVideoId: 'devPlace001', status: 'unpublished' });
    await student('/v1/premiere/today').expect(errorCode(403, 'SUBSCRIPTION_REQUIRED'));
    expect(
      ((await student(studentPath).expect(200)).body.items as { id: string }[]).map((item) => item.id),
    ).toEqual([visible]);
    expect((await student(`${studentPath}/${visible}`).expect(200)).body.description).toBe(
      'Practice breathing',
    );
    await student(`${studentPath}/${hidden}`).expect(errorCode(404, 'NOT_FOUND'));
    await student(`${studentPath}/${new ObjectId().toHexString()}`).expect(errorCode(404, 'NOT_FOUND'));
    await server().get(studentPath).expect(401);
  });

  it.each(['suspended', 'blocked', 'pending_deletion'])(
    'FR-026 rejects a %s student consistently',
    async (status) => {
      await db.collection('student_accounts').updateOne({ _id: studentId }, { $set: { status } });
      for (const path of [
        studentPath,
        `${studentPath}/categories`,
        `${studentPath}/${new ObjectId().toHexString()}`,
      ]) {
        await student(path).expect(403);
      }
    },
  );

  it('FR-031 and FR-032 allow only the student session lastSeenAt touch across all catalogue requests', async () => {
    const id = await fixture();
    const sessions = db.collection('student_sessions');
    const old = new Date(clock.now().getTime() - 6 * 60_000);
    for (const path of [studentPath, `${studentPath}/${id}`, `${studentPath}/categories`]) {
      const reset = await sessions.updateOne({ _id: studentId }, { $set: { lastSeenAt: old } });
      expect(reset.matchedCount).toBe(1);
      const before = await snapshot();
      expect(before.student_sessions).toEqual([expect.objectContaining({ _id: studentId, lastSeenAt: old })]);
      await student(path).expect(200);
      expect(await snapshot()).toEqual({
        ...before,
        student_sessions: [{ ...before.student_sessions![0], lastSeenAt: clock.now() }],
      });
    }
    const documented = Object.keys(buildOpenApiDocument(app.app).paths).filter((path) =>
      path.startsWith(studentPath),
    );
    expect(documented.sort()).toEqual(
      [studentPath, `${studentPath}/categories`, `${studentPath}/{id}`].sort(),
    );
    const beforeMissing = await snapshot();
    for (const suffix of ['progress', 'view', 'views']) {
      await student(`${studentPath}/${id}/${suffix}`, 'post').send({ seconds: 20 }).expect(404);
    }
    expect(await snapshot()).toEqual(beforeMissing);
  });

  it('FR-115 rolls back the free-video write and event on an audit failure', async () => {
    const audit = app.app.get(AuditService);
    const original = audit.record.bind(audit);
    const spy = jest.spyOn(audit, 'record').mockImplementationOnce(async (...args) => {
      await original(...args);
      throw new Error('Test failure after audit write');
    });
    const before = await snapshot();
    try {
      await staff('post', staffPath).send(input()).expect(500);
      expect(spy).toHaveBeenCalledTimes(1);
      expect(await snapshot()).toEqual(before);
    } finally {
      spy.mockRestore();
    }
  });

  it('FR-026 and FR-099 check authentication, permissions and CSRF on all admin routes', async () => {
    const id = new ObjectId().toHexString();
    const path = `${staffPath}/${id}`;
    const routes = [
      ['get', staffPath],
      ['get', path],
      ['post', lookupPath],
      ['post', staffPath],
      ['patch', path],
      ['post', `${path}/publish`],
      ['post', `${path}/unpublish`],
      ['delete', path],
    ] as const;
    for (const [method, route] of routes) {
      await server()[method](route).expect(401);
      await staff(method, route, viewer).expect(403);
      if (method !== 'get') await server()[method](route).set('Cookie', owner.cookie).expect(403);
    }
  });

  it('FR-028 rejects unknown input, invalid ids and malformed cursors', async () => {
    await staff('get', `${staffPath}?q=xy&bad=true`).expect(errorCode(400, 'VALIDATION_FAILED'));
    await staff('get', `${staffPath}?cursor=invalid`).expect(errorCode(400, 'VALIDATION_FAILED'));
    await student(`${studentPath}?limit=51`).expect(errorCode(400, 'VALIDATION_FAILED'));
    await student(`${studentPath}/categories?q=extra`).expect(errorCode(400, 'VALIDATION_FAILED'));
    await staff('get', `${staffPath}/bad-id`).expect(errorCode(404, 'NOT_FOUND'));
    await student(`${studentPath}/bad-id`).expect(errorCode(404, 'NOT_FOUND'));
    await staff('post', staffPath)
      .send({ ...input(), status: 'published' })
      .expect(errorCode(400, 'VALIDATION_FAILED'));
    const id = await fixture();
    await staff('patch', `${staffPath}/${id}`)
      .send({ youtubeUrl: input().youtubeUrl })
      .expect(errorCode(400, 'VALIDATION_FAILED'));
  });

  it('FR-028 migration 0012 registers, re-runs, creates all indexes and drops only free_videos', async () => {
    const migration = MIGRATIONS.find((entry) => entry.version === '0012');
    expect(migration?.name).toBe('free-videos');
    await migration!.up(db);
    const indexes = await collection().indexes();
    expect(indexes).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { youtubeVideoId: 1 }, unique: true }),
        expect.objectContaining({ key: { status: 1, createdAt: -1, _id: -1 } }),
        expect.objectContaining({ key: { categoryId: 1, status: 1, createdAt: -1 } }),
        expect.objectContaining({ weights: { title: 10, description: 1 } }),
      ]),
    );
    const runner = new MigrationRunner(db, MIGRATIONS, () => clock.now());
    expect(await runner.down()).toEqual(['0013']);
    await migration!.down(db);
    expect(await db.listCollections({ name: 'free_videos' }).hasNext()).toBe(false);
    expect(await category().countDocuments()).toBe(2);
    await migration!.up(db);
    expect(await runner.up()).toEqual(['0013']);
    expect(await runner.up()).toEqual([]);
  });

  it('FR-028 and FR-099 OpenAPI describes routes, responses and lookup errors without drift', () => {
    const document = buildOpenApiDocument(app.app);
    expect(
      Object.keys(document.paths)
        .filter((path) => path.startsWith(staffPath) || path.startsWith(studentPath))
        .sort(),
    ).toEqual(
      [
        staffPath,
        `${staffPath}/categories`,
        lookupPath,
        `${staffPath}/{id}`,
        `${staffPath}/{id}/publish`,
        `${staffPath}/{id}/unpublish`,
        studentPath,
        `${studentPath}/{id}`,
        `${studentPath}/categories`,
      ].sort(),
    );
    const lookupOperation = JSON.stringify(document.paths[lookupPath]?.post);
    for (const code of [
      'YOUTUBE_URL_INVALID',
      'YOUTUBE_VIDEO_NOT_FOUND',
      'YOUTUBE_VIDEO_NOT_EMBEDDABLE',
      'YOUTUBE_LOOKUP_UNAVAILABLE',
      'YOUTUBE_LOOKUP_FAILED',
    ]) {
      expect(lookupOperation).toContain(code);
    }
    expect(document.paths[studentPath]?.get?.responses['200']).toHaveProperty(
      'content.application/json.schema',
    );
    expect(serializeOpenApi(document)).toBe(
      readFileSync('../docs/api/openapi.json', 'utf8').replace(/\r\n/g, '\n'),
    );
  });

  it('FR-026 dev seed refuses staging and prod and explains the prerequisite', async () => {
    const config = app.app.get<AppConfig>(APP_CONFIG);
    for (const APP_ENV of ['staging', 'prod'] as const) {
      await expect(seedFreeVideos({ ...config, APP_ENV }, clock)).rejects.toThrow(
        'only available in dev or test',
      );
    }
    await expect(seedFreeVideos(config, clock)).rejects.toThrow('Run dev:seed-media first');
  });

  it('FR-026 dev seed creates and publishes exactly three placeholders once with CLI audit events', async () => {
    await category().deleteMany({});
    await app.app.get(MediaService).seedDevMedia();
    const config = app.app.get<AppConfig>(APP_CONFIG);
    const offset = (await events()).length;
    await category().updateOne({ nameKey: 'pranayama' }, { $set: { status: 'inactive' } });
    const beforeMissingCategory = await snapshot();
    await expect(seedFreeVideos(config, clock)).rejects.toThrow('Run dev:seed-media first');
    expect(await snapshot()).toEqual(beforeMissingCategory);
    await category().updateOne({ nameKey: 'pranayama' }, { $set: { status: 'active' } });
    expect(await seedFreeVideos(config, clock)).toEqual({ created: 3, published: 3 });
    const rows = await collection().find().sort({ youtubeVideoId: 1 }).toArray();
    expect(rows.map((row) => row.youtubeVideoId)).toEqual(['devPlace001', 'devPlace002', 'devPlace003']);
    expect(new Set(rows.map((row) => row.categoryId.toHexString())).size).toBe(3);
    expect(rows).toEqual(
      Array(3).fill(
        expect.objectContaining({ title: expect.stringContaining('DEV PLACEHOLDER'), status: 'published' }),
      ),
    );
    expect(await seedFreeVideos({ ...config, APP_ENV: 'dev' }, clock)).toEqual({ created: 0, published: 0 });
    expect((await events()).slice(offset).map((entry) => entry.actor)).toEqual(
      Array(6).fill({ type: 'cli' }),
    );
  });
});
