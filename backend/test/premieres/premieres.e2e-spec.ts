import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { seedPremiere } from '../../scripts/dev/seed-premiere';
import { configSchema } from '../../src/core/config/config.schema';
import { MediaRepository } from '../../src/modules/media/media.repository';
import { MediaService } from '../../src/modules/media/media.service';
import { mongoTestUri } from '../support/mongo';
import { testConfig } from '../support/test-config';
import { ObjectId, type Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { MIGRATIONS } from '../../src/core/database/migrations';
import { AuditService } from '../../src/modules/audit/audit.service';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { buildOpenApiDocument } from '../../src/app/openapi';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';

describe('Task 22 premiere scheduling', () => {
  const instant = '2026-12-23T18:29:59.999Z';
  const day = '2026-12-23';
  const tomorrow = '2026-12-24';
  const admin = '/v1/admin/premieres';
  const current = '/v1/premiere/today';
  const media = '/v1/admin/media';
  const clock = new FixedClock(instant);
  const fake = new FakeIdentityVerifier();
  const studentId = new ObjectId();
  const ownerId = new ObjectId();
  const mediaIds = [new ObjectId(), new ObjectId(), new ObjectId()];
  const [first, second, third] = mediaIds.map((id) => id.toHexString()) as [string, string, string];
  let app: TestApp;
  let db: Db;
  let cookie: string;
  let viewer: string;
  let csrf: string;
  let allowed: boolean | undefined;
  let studentSession: string | undefined;
  const server = () => request(app.app.getHttpServer());
  const assets = () => db.collection('media_assets');
  const days = () => db.collection('premiere_days');
  const picks = () => db.collection('premiere_fallback_picks');
  const events = () =>
    db
      .collection('audit_events')
      .find({ action: /^(premiere[._]|media\.delete)/ })
      .sort({ seq: 1 })
      .toArray();
  const write = (method: 'post' | 'patch' | 'put' | 'delete', path: string, body?: object) => {
    const req = server()[method](path).set('Cookie', cookie).set('X-CSRF-Token', csrf);
    return body ? req.send(body) : req;
  };
  const schedule = (istDay: string, mediaId = first) => write('post', admin, { istDay, mediaId });
  const cancel = (istDay: string) => write('post', `${admin}/${istDay}/cancel`);
  const list = (...ids: string[]) => write('put', `${admin}/fallback`, { mediaIds: ids });
  let reauthCount = 0;
  const remove = (id: string) => {
    const token = `premiere-reauth-${++reauthCount}`;
    register('premiere-owner', '+919000000083', token);
    return write('delete', `${media}/${id}`).set('X-Reauth-Token', token);
  };
  const status = (http: number, code: string) => (res: request.Response) => {
    expect(res.status).toBe(http);
    expect(res.body.error.code).toBe(code);
  };

  function register(uid: string, phoneNumber: string, token = uid) {
    fake.register(token, {
      uid,
      phoneNumber,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 3600_000),
    });
  }

  async function signInStudent() {
    register('premiere-student', '+919000000085');
    if (!studentSession) {
      const login = await server()
        .post('/v1/auth/student/sessions')
        .send({ idToken: 'premiere-student', deviceId: 'premiere-test-device' })
        .expect(201);
      studentSession = login.body.sessionToken as string;
    }
    return studentSession;
  }

  async function today(path = current) {
    const session = await signInStudent();
    return () =>
      server()
        .get(path)
        .set('Authorization', `Bearer ${session}`)
        .set('X-Firebase-Token', 'premiere-student');
  }

  beforeAll(async () => {
    app = await createTestApp({
      override: (builder) =>
        builder
          .overrideProvider(IdentityVerifier)
          .useValue(fake)
          .overrideProvider(Clock)
          .useValue(clock)
          .overrideProvider('STUDENT_ENTITLEMENT')
          .useValue({
            hasActiveSubscription: () => allowed === true,
          }),
    });
    db = app.app.get<Db>(MONGO_DB);
    for (const [uid, phoneNumber, isOwner] of [
      ['premiere-owner', '+919000000083', true],
      ['premiere-viewer', '+919000000084', false],
    ] as const) {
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
      const res = await server().post('/v1/admin/auth/sessions').send({ idToken: uid }).expect(201);
      if (isOwner) {
        cookie = res.headers['set-cookie']?.[0] ?? '';
        csrf = res.body.csrfToken as string;
      } else viewer = res.headers['set-cookie']?.[0] ?? '';
    }
    const categoryId = new ObjectId();
    const difficultyId = new ObjectId();
    await db.collection('video_categories').insertOne({
      _id: categoryId,
      name: 'Yoga',
      nameKey: 'yoga',
      order: 0,
      status: 'active',
    });
    await db.collection('difficulty_levels').insertOne({
      _id: difficultyId,
      name: 'Beginner',
      nameKey: 'beginner',
      order: 0,
      status: 'active',
    });
    await assets().insertMany(
      mediaIds.map((_id, index) => ({
        _id,
        categoryId,
        difficultyId,
        title: `Private title ${index}`,
        description: `Private description ${index}`,
        instructorName: 'Instructor',
        durationSeconds: 600,
        processingStatus: 'ready',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        createdBy: ownerId,
      })),
    );
  });

  beforeEach(async () => {
    clock.set(instant);
    allowed = true;
    for (const collection of [
      'premiere_days',
      'premiere_revisions',
      'premiere_fallback',
      'premiere_fallback_picks',
    ]) {
      await db.collection(collection).deleteMany({});
    }
    await assets().updateMany(
      {},
      { $set: { processingStatus: 'ready' }, $unset: { deletedAt: '', deletedBy: '' } },
    );
    await db.collection('student_accounts').replaceOne(
      { _id: studentId },
      {
        _id: studentId,
        firebaseUid: 'premiere-student',
        phoneNumber: '+919000000085',
        fullName: 'Premiere Student',
        email: 'premiere@example.test',
        dateOfBirth: '2000-01-01',
        gender: 'other',
        status: 'active',
        createdAt: clock.now(),
        updatedAt: clock.now(),
      },
      { upsert: true },
    );
  });

  afterAll(async () => {
    await app?.app.close();
    await app?.dropDatabase();
  });

  it('FR-096 accepts today and day 365, rejects yesterday, day 366 and a taken day', async () => {
    await schedule(day).expect(201);
    await schedule('2027-12-23').expect(201);
    await schedule('2026-12-22').expect(status(409, 'PREMIERE_DAY_LOCKED'));
    await schedule('2027-12-24').expect(status(422, 'PREMIERE_DAY_OUT_OF_RANGE'));
    await schedule(day, second).expect(status(409, 'PREMIERE_DAY_TAKEN'));
  });

  it('FR-096 rejects invalid, unknown, unready and deleted media', async () => {
    await assets().updateOne({ _id: mediaIds[0] }, { $set: { processingStatus: 'failed' } });
    await assets().updateOne({ _id: mediaIds[1] }, { $set: { deletedAt: clock.now() } });
    for (const id of [first, second, new ObjectId().toHexString(), 'bad-id']) {
      await schedule(day, id).expect(status(422, 'MEDIA_NOT_PLAYABLE'));
    }
  });

  it('FR-096 and FR-115 roll back bulk scheduling when the last day conflicts and reject duplicate input', async () => {
    await schedule(tomorrow).expect(201);
    const before = await events();
    const bulk = (items: object[]) => write('post', `${admin}/bulk`, { items });
    const taken = await bulk([
      { istDay: day, mediaId: first },
      { istDay: tomorrow, mediaId: second },
    ]).expect(status(409, 'PREMIERE_DAY_TAKEN'));
    expect(taken.body.error.details.days).toEqual([tomorrow]);
    await bulk([
      { istDay: day, mediaId: first },
      { istDay: day, mediaId: second },
    ]).expect(status(400, 'VALIDATION_FAILED'));
    expect(await days().countDocuments()).toBe(1);
    expect(await events()).toEqual(before);
  });

  it('FR-098 reuses media across multiple days and in fallback', async () => {
    await list(first).expect(200);
    await write('post', `${admin}/bulk`, {
      items: [
        { istDay: day, mediaId: first },
        { istDay: tomorrow, mediaId: first },
      ],
    }).expect(201);
    expect(await days().countDocuments({ mediaId: mediaIds[0] })).toBe(2);
  });

  it('FR-097 edits today and future days, leaves no-op revisions and audit unchanged, and keeps cancellation history', async () => {
    const get = await today();
    await list(third).expect(200);
    await schedule(day).expect(201);
    await schedule(tomorrow).expect(201);
    const replace = (date: string, mediaId: string) => write('patch', `${admin}/${date}`, { mediaId });
    const revision = async (n: number) => expect((await get().expect(200)).body.revision).toBe(n);
    await revision(1);
    await replace(tomorrow, second).expect(200);
    await cancel(tomorrow).expect(200);
    await revision(1);
    await replace(day, second).expect(200);
    await revision(2);
    const replaced = await events();
    await replace(day, second).expect(200);
    expect(await events()).toEqual(replaced);
    await revision(2);
    await cancel(day).expect(200);
    const cancelled = await events();
    await cancel(day).expect(200);
    expect(await events()).toEqual(cancelled);
    const fallback = await get().expect(200);
    expect(fallback.body).toMatchObject({ revision: 3, source: 'fallback', media: { id: third } });
    await schedule(day).expect(201);
    await revision(4);
    expect(await days().countDocuments({ istDay: day })).toBe(2);
    for (const req of [replace('2026-12-22', first), cancel('2026-12-22')]) {
      await req.expect(status(409, 'PREMIERE_DAY_LOCKED'));
    }
  });

  it('FR-013 and FR-022 switch exactly at IST midnight, expose today only and return no URL', async () => {
    await schedule(day).expect(201);
    await schedule(tomorrow, second).expect(201);
    const get = await today();
    const prev = await get().expect(200);
    expect(prev.body).toEqual({
      istDay: day,
      revision: 1,
      source: 'scheduled',
      endsAt: '2026-12-23T18:30:00.000Z',
      media: {
        id: first,
        title: 'Private title 0',
        description: 'Private description 0',
        category: { name: 'Yoga' },
        difficulty: { name: 'Beginner' },
        instructorName: 'Instructor',
        durationSeconds: 600,
      },
    });
    await get().query({ istDay: tomorrow }).expect(status(400, 'VALIDATION_FAILED'));
    await get().query({ unrecognized: '1' }).expect(status(400, 'VALIDATION_FAILED'));
    clock.set('2026-12-23T18:30:00.000Z');
    expect((await get().expect(200)).body).toMatchObject({
      istDay: tomorrow,
      source: 'scheduled',
      endsAt: '2026-12-24T18:30:00.000Z',
      media: { id: second },
    });
  });

  it('FR-015 denies before reading or picking and returns the same error when nothing is playable', async () => {
    allowed = false;
    await list(first).expect(200);
    const get = await today();
    await get().expect(status(403, 'SUBSCRIPTION_REQUIRED'));
    await list().expect(200);
    await get().expect(status(403, 'SUBSCRIPTION_REQUIRED'));
    expect(await picks().countDocuments()).toBe(0);
  });

  it('FR-023 rotates across requests, skips unopened or scheduled days and wraps at the end', async () => {
    await list(first, second, third).expect(200);
    await schedule('2026-12-25', first).expect(201);
    const get = await today();
    const expectPick = async (source: string, id: string) =>
      expect((await get().expect(200)).body).toMatchObject({ source, media: { id } });
    await expectPick('fallback', first);
    await expectPick('fallback', first);
    clock.set('2026-12-24T18:30:00.000Z');
    await expectPick('scheduled', first);
    clock.set('2026-12-25T18:30:00.000Z');
    await expectPick('fallback', second);
    clock.set('2026-12-26T18:30:00.000Z');
    await expectPick('fallback', third);
    clock.set('2026-12-27T18:30:00.000Z');
    await expectPick('fallback', first);
    expect(await picks().countDocuments()).toBe(4);
  });

  it('FR-023 and FR-097 keep the daily pick through list edits and scheduling and resume rotation from its index', async () => {
    await list(first, second, third).expect(200);
    const get = await today();
    expect((await get().expect(200)).body.media.id).toBe(first);
    await list(second, third).expect(200);
    expect((await get().expect(200)).body.media.id).toBe(first);
    await schedule(day, third).expect(201);
    expect((await get().expect(200)).body).toMatchObject({
      source: 'scheduled',
      revision: 1,
      media: { id: third },
    });
    clock.set('2026-12-23T18:30:00.000Z');
    expect((await get().expect(200)).body.media.id).toBe(second);
    expect(await picks().countDocuments()).toBe(2);
  });

  it('FR-023 falls back for an unplayable schedule, skips bad entries and logs no private text', async () => {
    await list(first, second, third).expect(200);
    await schedule(day).expect(201);
    await assets().updateMany(
      { _id: { $in: mediaIds.slice(0, 2) } },
      { $set: { processingStatus: 'failed' } },
    );
    const get = await today();
    expect((await get().expect(200)).body).toMatchObject({ source: 'fallback', media: { id: third } });
    expect(app.logs.entries()).toEqual(
      expect.arrayContaining([expect.objectContaining({ level: 40, mediaId: first })]),
    );
    expect(app.logs.text()).not.toMatch(/Private title|Private description/);
  });

  it('FR-023 returns unavailable when all choices are unplayable, without persisting a pick', async () => {
    await list(first, second).expect(200);
    await assets().updateMany({}, { $set: { processingStatus: 'failed' } });
    const get = await today();
    await get().expect(status(404, 'PREMIERE_UNAVAILABLE'));
    expect(await picks().countDocuments()).toBe(0);
  });

  it('FR-023 persists one pick for 20 simultaneous requests on MongoDB', async () => {
    await list(first, second).expect(200);
    const get = await today();
    const responses = await Promise.all(Array.from({ length: 20 }, () => get().expect(200)));
    expect(responses.map((res) => res.body.media.id as string)).toEqual(Array<string>(20).fill(first));
    expect(await picks().countDocuments()).toBe(1);
  });

  it('FR-105 blocks deletion for active and upcoming schedules, list membership and today’s fallback pick', async () => {
    await schedule(day).expect(201);
    await schedule(tomorrow, second).expect(201);
    await list(third).expect(200);
    for (const [id, date] of [
      [first, day],
      [second, tomorrow],
    ] as const) {
      const res = await remove(id).expect(status(409, 'MEDIA_IN_USE'));
      expect(res.body.error.details.days).toEqual([date]);
    }
    await remove(third).expect(status(409, 'MEDIA_IN_FALLBACK_LIST'));
    await cancel(day).expect(200);
    const get = await today();
    await get().expect(200);
    await list().expect(200);
    await remove(third).expect(status(409, 'MEDIA_IN_USE'));
    await write('delete', `${media}/${third}`).expect(401);
  });

  it('FR-106 tombstones media used only in the past, keeps history and makes repeat deletion a no-op', async () => {
    await list(first).expect(200);
    const get = await today();
    await get().expect(200);
    await list().expect(200);
    await schedule(day).expect(201);
    const previousDays = await days().find().toArray();
    const previousPicks = await picks().find().toArray();
    clock.set('2026-12-23T18:30:00.000Z');
    await remove(first).expect(200);
    expect((await server().get(`${media}/${first}`).set('Cookie', cookie).expect(200)).body).toMatchObject({
      id: first,
      title: 'Private title 0',
      description: 'Private description 0',
      durationSeconds: 600,
      deletedAt: clock.now().toISOString(),
    });
    const defaultList = await server().get(media).set('Cookie', cookie).expect(200);
    expect(JSON.stringify(defaultList.body)).not.toContain(first);
    const all = await server().get(media).query({ includeDeleted: 'true' }).set('Cookie', cookie).expect(200);
    expect(JSON.stringify(all.body)).toContain(first);
    await write('patch', `${media}/${first}`, { title: 'New title' }).expect(status(409, 'MEDIA_DELETED'));
    const after = await events();
    await remove(first).expect(200);
    expect(await days().find().toArray()).toEqual(previousDays);
    expect(await picks().find().toArray()).toEqual(previousPicks);
    expect(await events()).toEqual(after);
    expect(after.at(-1)?.action).toBe('media.delete');
    await schedule(tomorrow, second).expect(201);
    await write('patch', `${admin}/${tomorrow}`, { mediaId: first }).expect(
      status(422, 'MEDIA_NOT_PLAYABLE'),
    );
    await write('patch', `${admin}/${tomorrow}`, { mediaId: 'invalid' }).expect(
      status(422, 'MEDIA_NOT_PLAYABLE'),
    );
    await write('patch', `${admin}/2026-12-25`, { mediaId: first }).expect(status(404, 'NOT_FOUND'));
    await list(first).expect(status(422, 'MEDIA_NOT_PLAYABLE'));
    await list('invalid').expect(status(422, 'MEDIA_NOT_PLAYABLE'));
    await server().get(`${admin}/fallback`).set('Cookie', cookie).expect(200, { items: [] });
  });

  it('FR-115 rolls back the schedules and earlier audit event if an audit write fails in bulk', async () => {
    const audit = app.app.get(AuditService);
    const original = audit.record.bind(audit);
    const spy = jest
      .spyOn(audit, 'record')
      .mockImplementationOnce(original)
      .mockRejectedValueOnce(new Error('Synthetic audit failure'));
    try {
      const before = await events();
      const res = await write('post', `${admin}/bulk`, {
        items: [
          { istDay: day, mediaId: first },
          { istDay: tomorrow, mediaId: second },
        ],
      });
      expect(res.status).toBeGreaterThanOrEqual(500);
      expect(await days().countDocuments()).toBe(0);
      expect(await events()).toEqual(before);
    } finally {
      spy.mockRestore();
    }
  });

  it('FR-096 and FR-022 enforce admin authorization, staff CSRF and student authorization', async () => {
    await server().get(admin).expect(401);
    await server().get(admin).set('Cookie', viewer).expect(403);
    await server().post(admin).set('Cookie', cookie).send({ istDay: day, mediaId: first }).expect(403);
    await server().get(current).expect(401);
    const get = await today();
    await db.collection('student_accounts').updateOne({ _id: studentId }, { $set: { status: 'suspended' } });
    await get().expect(status(403, 'STUDENT_ACCESS_DENIED'));
    await db
      .collection('student_accounts')
      .updateOne({ _id: studentId }, { $set: { status: 'pending_deletion' } });
    await get().expect(status(403, 'STUDENT_PENDING_DELETION'));
    await server().get('/v1/premiere/tomorrow').expect(404);
  });

  it('FR-096 rejects unknown fields, malformed paths, conflicting fallback validation and oversized ranges', async () => {
    await write('post', admin, { istDay: day, mediaId: first, unknown: true }).expect(
      status(400, 'VALIDATION_FAILED'),
    );
    await server()
      .get(admin)
      .query({ extra: true })
      .set('Cookie', cookie)
      .expect(status(400, 'VALIDATION_FAILED'));
    await server().get(admin).query({ from: day, to: '2027-06-01' }).set('Cookie', cookie).expect(400);
    await write('patch', `${admin}/2026-02-30`, { mediaId: first }).expect(status(404, 'NOT_FOUND'));
    await cancel(tomorrow).expect(status(404, 'NOT_FOUND'));
    await list(first, first).expect(status(400, 'VALIDATION_FAILED'));
    const missing = new ObjectId().toHexString();
    const invalid = await list(first, missing).expect(status(422, 'MEDIA_NOT_PLAYABLE'));
    expect(invalid.body.error.details.mediaIds).toEqual([missing]);
  });

  it('FR-096 migration 0011 adds the collection indexes, can rerun and rolls down independently', async () => {
    const migration = MIGRATIONS.find((item) => item.version === '0011');
    expect(migration?.name).toBe('premieres');
    await migration?.up(db);
    expect(await days().indexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          key: { istDay: 1 },
          unique: true,
          partialFilterExpression: { status: 'scheduled' },
        }),
        expect.objectContaining({ key: { mediaId: 1, status: 1, istDay: 1 } }),
      ]),
    );
    expect(await picks().indexes()).toContainEqual(
      expect.objectContaining({ key: { istDay: 1 }, unique: true }),
    );
    await migration!.down(db);
    expect(await db.listCollections({ name: 'premiere_days' }).hasNext()).toBe(false);
    expect(await assets().countDocuments()).toBe(3);
    await migration!.up(db);
  });

  it('FR-096 and FR-022 expose typed OpenAPI responses and errors', () => {
    const paths = buildOpenApiDocument(app.app).paths;
    expect(paths[admin]?.post?.responses).toEqual(
      expect.objectContaining({
        '201': expect.any(Object),
        '409': expect.any(Object),
        '422': expect.any(Object),
      }),
    );
    expect(paths[`${admin}/bulk`]?.post?.responses['201']).toBeDefined();
    expect(paths[`${admin}/{istDay}`]?.patch?.responses['200']).toBeDefined();
    expect(paths[`${admin}/{istDay}/cancel`]?.post?.responses['200']).toBeDefined();
    expect(paths[`${admin}/fallback`]?.put?.responses['200']).toBeDefined();
    expect(paths[current]?.get?.responses).toEqual(
      expect.objectContaining({
        '200': expect.any(Object),
        '403': expect.any(Object),
        '404': expect.any(Object),
      }),
    );
    expect(paths[`${media}/{id}`]?.delete?.responses['409']).toBeDefined();
    expect(paths[`${media}/{id}`]?.delete?.security).toEqual([
      { 'staff-session': [], 'csrf-token': [], 'reauth-token': [] },
    ]);
  });

  it('FR-105 serializes a delete paused at its repository read against an upcoming schedule', async () => {
    const repository = app.app.get(MediaRepository);
    const original = repository.findAsset.bind(repository);
    let notify!: () => void;
    let release!: () => void;
    const read = new Promise<void>((resolve) => {
      notify = resolve;
    });
    const resume = new Promise<void>((resolve) => {
      release = resolve;
    });
    const hook = jest.spyOn(repository, 'findAsset').mockImplementationOnce(async (id, session) => {
      const result = await original(id, session);
      notify();
      await resume;
      return result;
    });
    const deleting = remove(first).then((res) => res);
    try {
      const result = await Promise.race([
        deleting.then((response) => response.status),
        read.then(() => 'paused'),
      ]);
      expect(result).toBe('paused');
      await schedule(tomorrow).expect(201);
    } finally {
      release();
      hook.mockRestore();
      await deleting;
    }
    status(409, 'MEDIA_IN_USE')(await deleting);
    expect(await days().countDocuments({ istDay: tomorrow, mediaId: mediaIds[0] })).toBe(1);
    expect(await assets().countDocuments({ _id: mediaIds[0], deletedAt: { $exists: true } })).toBe(0);
  });

  it('FR-015 defaults to denial, while the flag unlocks the dev app', async () => {
    const base = {
      MONGODB_URI: 'mongodb://127.0.0.1:1/test',
      MONGODB_DB: 'test',
      FIREBASE_PROJECT_ID: 'yoga-test',
      STAFF_CSRF_SECRET: 'test-only-'.repeat(4),
      ADMIN_ORIGINS: 'https://admin.test.example',
      STORAGE_DRIVER: 'local',
      LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-test-storage'),
      STORAGE_SIGNING_SECRET: 'test-storage-signing-secret-0123456789012345',
      FIREBASE_CREDENTIALS_JSON: JSON.stringify({
        project_id: 'yoga-test',
        client_email: 'fake@example.test',
        private_key: 'fixture',
      }),
    };
    for (const env of ['prod', 'staging']) {
      const result = configSchema.safeParse({ ...base, APP_ENV: env, DEV_ENTITLE_ALL_STUDENTS: 'true' });
      expect(result.error?.issues.some((issue) => issue.path[0] === 'DEV_ENTITLE_ALL_STUDENTS')).toBe(true);
    }
    const config = configSchema.parse({ ...base, APP_ENV: 'dev', DEV_ENTITLE_ALL_STUDENTS: 'true' });
    expect(config).toHaveProperty('DEV_ENTITLE_ALL_STUDENTS', true);
    const session = await signInStudent();
    for (const enabled of [false, true]) {
      const branch = await createTestApp({
        skipMigrations: true,
        config: {
          MONGODB_DB: db.databaseName,
          APP_ENV: 'dev',
          ...(enabled ? { DEV_ENTITLE_ALL_STUDENTS: true } : {}),
        },
        override: (builder) =>
          builder.overrideProvider(Clock).useValue(clock).overrideProvider(IdentityVerifier).useValue(fake),
      });
      const get = () =>
        request(branch.app.getHttpServer())
          .get(current)
          .set('Authorization', `Bearer ${session}`)
          .set('X-Firebase-Token', 'premiere-student');
      try {
        await get().expect(
          enabled ? status(404, 'PREMIERE_UNAVAILABLE') : status(403, 'SUBSCRIPTION_REQUIRED'),
        );
        await list(first).expect(200);
        await get().expect(enabled ? 200 : 403);
        expect(await picks().countDocuments()).toBe(enabled ? 1 : 0);
        await list().expect(200);
      } finally {
        await branch.app.close();
      }
    }
  });

  it('FR-096 seeds once after the placeholder media, is idempotent, and rejects production and missing media', async () => {
    const file = 'scripts/dev/seed-premiere.ts';
    expect(existsSync(file)).toBe(true);
    const config = testConfig({ MONGODB_URI: mongoTestUri(), MONGODB_DB: db.databaseName });
    await expect(seedPremiere({ ...config, APP_ENV: 'prod' }, clock)).rejects.toMatchObject({
      code: 'DEV_PREMIERE_ENV_REQUIRED',
      message: 'Premiere seed is only available in dev or test',
    });
    await expect(seedPremiere(config, clock)).rejects.toMatchObject({
      code: 'DEV_PREMIERE_MEDIA_REQUIRED',
      message: expect.stringContaining('dev:seed-media'),
    });
    await app.app.get(MediaService).seedDevMedia();
    try {
      const before = (await events()).length;
      await expect(seedPremiere(config, clock)).resolves.toEqual({
        readied: 3,
        fallbackLists: 1,
        scheduled: 2,
      });
      await expect(seedPremiere(config, clock)).resolves.toEqual({
        readied: 0,
        fallbackLists: 0,
        scheduled: 0,
      });
      expect(
        await assets().countDocuments({
          title: /^DEV PLACEHOLDER - /,
          processingStatus: 'ready',
          durationSeconds: 600,
        }),
      ).toBe(3);
      expect((await days().distinct('istDay')).sort()).toEqual(['2026-12-24', '2026-12-25']);
      expect((await events()).slice(before).map((event) => (event.actor as { type: string }).type)).toEqual([
        'cli',
        'cli',
        'cli',
      ]);
    } finally {
      await assets().deleteMany({ title: /^DEV PLACEHOLDER - / });
    }
  });

  it('FR-097 and FR-115 audit schedule, replace, cancel and fallback change with ids only', async () => {
    const before = (await events()).length;
    await list(first, second).expect(200);
    await list(first, second).expect(200);
    await schedule(day).expect(201);
    await write('patch', `${admin}/${day}`, { mediaId: second }).expect(200);
    await cancel(day).expect(200);
    const recorded = (await events()).slice(before);
    expect(recorded.map((event) => [event.action as string, event.metadata as object])).toEqual([
      ['premiere_fallback.update', { listLength: 2 }],
      ['premiere.schedule', { istDay: day, mediaId: first }],
      ['premiere.replace', { istDay: day, oldMediaId: first, newMediaId: second }],
      ['premiere.cancel', { istDay: day, mediaId: second }],
    ]);
    expect(JSON.stringify(recorded)).not.toMatch(/Private title|Private description/);
  });

  it('FR-096 lists future days with safe media details and includes cancelled rows only on request', async () => {
    await schedule(day).expect(201);
    await schedule(tomorrow, second).expect(201);
    await cancel(day).expect(200);
    await schedule('2027-01-23', third).expect(201);
    const get = () => server().get(admin).set('Cookie', cookie);
    const response = await get().expect(200);
    const scheduled = {
      istDay: tomorrow,
      status: 'scheduled',
      media: { id: second, title: 'Private title 1', processingStatus: 'ready', deleted: false },
    };
    expect(response.body).toEqual([scheduled]);
    const history = await get().query({ from: day, to: tomorrow, includeCancelled: 'true' }).expect(200);
    expect(history.body).toEqual([
      {
        istDay: day,
        status: 'cancelled',
        media: { id: first, title: 'Private title 0', processingStatus: 'ready', deleted: false },
      },
      scheduled,
    ]);
    await get().query({ from: tomorrow, to: day }).expect(status(400, 'VALIDATION_FAILED'));
  });
});
