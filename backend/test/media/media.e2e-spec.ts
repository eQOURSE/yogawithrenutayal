import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Collection, ObjectId, type MongoClient, type Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MIGRATIONS } from '../../src/core/database/migrations';
import { MONGO_CLIENT, MONGO_DB } from '../../src/core/database/mongo.tokens';
import { TransactionRunner } from '../../src/core/database/transaction-runner';
import { MigrationRunner } from '../../src/core/database/migrations/migration-runner';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { MediaRepository } from '../../src/modules/media/media.repository';
import { MediaService } from '../../src/modules/media/media.service';
import { buildOpenApiDocument } from '../../src/app/openapi';
import { AuditService } from '../../src/modules/audit/audit.service';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';
import { LocalDiskStorage } from '../../src/platform/storage/local-disk-storage';
import { MediaUploadExpiryJob } from '../../src/modules/media/media-upload-expiry.job';

function barrier() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { promise, resolve: release };
}

describe('Task 18 media administration', () => {
  let testApp: TestApp;
  let db: Db;
  let cookie: string;
  let csrf: string;
  let viewerCookie: string;
  const clock = new FixedClock('2026-12-22T01:00:00.000Z');
  const fake = new FakeIdentityVerifier();
  const media = '/v1/admin/media';
  const categories = '/v1/admin/video-categories';
  const difficulties = '/v1/admin/difficulty-levels';
  const secretText = 'Unique Sentinel Media Text';
  const server = () => request(testApp.app.getHttpServer());
  const get = (path: string) => server().get(path).set('Cookie', cookie);
  const write = (method: 'post' | 'patch', path: string, body?: object) =>
    server()
      [method](path)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .send(body ?? {});
  const events = () =>
    db
      .collection<{
        action: string;
        seq: number;
        metadata: Record<string, string>;
        target: { type: string; id: string };
        actor: { type: string };
      }>('audit_events')
      .find({ action: /^(media|difficulty|video_category)\./ })
      .sort({ seq: 1 })
      .toArray();

  beforeAll(async () => {
    testApp = await createTestApp({
      override: (builder) =>
        builder.overrideProvider(IdentityVerifier).useValue(fake).overrideProvider(Clock).useValue(clock),
    });
    db = testApp.app.get<Db>(MONGO_DB);
    async function signIn(uid: string, isSuperAdmin: boolean) {
      await db.collection('staff_accounts').insertOne({
        firebaseUid: uid,
        phoneNumber: isSuperAdmin ? '+919000000091' : '+919000000092',
        displayName: uid,
        status: 'active',
        isSuperAdmin,
        isOwner: isSuperAdmin,
        roleIds: [],
        createdAt: clock.now(),
        updatedAt: clock.now(),
      });
      fake.register(uid, {
        uid,
        signInProvider: 'phone',
        emailVerified: false,
        authTime: clock.now(),
        issuedAt: clock.now(),
        expiresAt: new Date('2026-12-22T02:00:00.000Z'),
      });
      return server().post('/v1/admin/auth/sessions').send({ idToken: uid }).expect(201);
    }
    const owner = await signIn('media-owner', true);
    cookie = owner.headers['set-cookie']?.[0] ?? '';
    csrf = owner.body.csrfToken as string;
    fake.register('media-owner-reauth', {
      uid: 'media-owner',
      signInProvider: 'phone',
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date('2026-12-22T02:00:00.000Z'),
    });
    viewerCookie = (await signIn('media-viewer', false)).headers['set-cookie']?.[0] ?? '';
  });

  afterAll(async () => {
    await testApp?.app.close();
    await testApp?.dropDatabase();
  });

  async function fixture(name: string) {
    const category = await write('post', categories, { name: name + ' category', order: 0 }).expect(201);
    const difficulty = await write('post', difficulties, { name: name + ' difficulty', order: 1 }).expect(
      201,
    );
    return {
      title: name + ' lesson',
      description: '# Yoga\n\tBreathe',
      categoryId: category.body.id as string,
      difficultyId: difficulty.body.id as string,
      instructorName: 'Demo Instructor',
    };
  }

  it.each([
    [categories, 'CATEGORY_NAME_TAKEN', 'video_category'],
    [difficulties, 'DIFFICULTY_NAME_TAKEN', 'difficulty'],
  ])('FR-095 and FR-115 manage %s and audit only changes', async (path, code, prefix) => {
    const before = (await events()).length;
    const created = await write('post', path, { name: '  Sentinel\u0000 Name ', order: 3 }).expect(201);
    expect(created.body).toMatchObject({ name: 'Sentinel Name', order: 3, status: 'active' });
    const id = created.body.id as string;
    expect(
      (await write('post', path, { name: ' sentinel NAME ', order: 1 }).expect(409)).body.error.code,
    ).toBe(code);
    const second = await write('post', path, { name: 'Reserved Name', order: 1 }).expect(201);
    expect(
      (await write('patch', path + '/' + id, { name: 'RESERVED NAME' }).expect(409)).body.error.code,
    ).toBe(code);
    await write('patch', path + '/' + id, { name: 'Edited Name', order: 2 }).expect(200);
    await write('patch', path + '/' + id, { name: 'Edited Name', order: 2 }).expect(200);
    for (const [action, status] of [
      ['deactivate', 'inactive'],
      ['reactivate', 'active'],
    ]) {
      const endpoint = path + '/' + id + '/' + action;
      expect((await write('post', endpoint).expect(200)).body.status).toBe(status);
      expect((await write('post', endpoint).expect(200)).body.status).toBe(status);
    }
    expect((await get(path).expect(200)).body).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id, name: 'Edited Name', order: 2, status: 'active' }),
        expect.objectContaining({ id: second.body.id }),
      ]),
    );
    const audits = (await events()).slice(before);
    expect(audits.map((event) => event.action)).toEqual(
      ['create', 'create', 'update', 'deactivate', 'reactivate'].map((action) => prefix + '.' + action),
    );
    expect(JSON.stringify(audits)).not.toMatch(/Sentinel Name|Edited Name|Reserved Name/);
    expect(audits[2]?.metadata).toEqual({ changedFields: 'name,order' });
    expect(audits[2]?.target).toEqual({ type: prefix, id });
  });

  it.each([
    [categories, 'categoryId', 'CATEGORY_NOT_FOUND'],
    [difficulties, 'difficultyId', 'DIFFICULTY_NOT_FOUND'],
  ] as const)('FR-095 keeps existing references readable when deactivating %s', async (path, key, code) => {
    const body = await fixture('Deactivation ' + key);
    const created = await write('post', media, body).expect(201);
    const url = media + '/' + (created.body.id as string);
    await write('post', path + '/' + body[key] + '/deactivate').expect(200);
    expect((await write('post', media, body).expect(422)).body.error.code).toBe(code);
    expect((await write('patch', url, { title: 'Changed lesson' }).expect(422)).body.error.code).toBe(code);
    expect((await get(url).expect(200)).body).toEqual(created.body);
    expect(
      (
        await get(media)
          .query({ [key]: body[key] })
          .expect(200)
      ).body.items,
    ).toEqual([expect.objectContaining({ id: created.body.id })]);
  });

  it('FR-093 FR-094 FR-098 creates stable library items, filters, pages and edits metadata', async () => {
    const initial = await fixture('Ashtanga');
    const replacement = await fixture('Restorative');
    const ids: string[] = [];
    for (const word of ['salute', 'balance', 'release']) {
      const result = await write('post', media, {
        ...initial,
        title: '  Ashtanga ' + word + '\u0001 ',
        description: ' # Yoga\n\tBreathe\u0001 ',
        instructorName: ' Instructor\u0007 ',
      }).expect(201);
      expect(result.body).toMatchObject({
        title: 'Ashtanga ' + word,
        description: '# Yoga\n\tBreathe',
        instructorName: 'Instructor',
        processingStatus: 'awaiting_upload',
      });
      ids.unshift(result.body.id as string);
    }
    const filter = {
      categoryId: initial.categoryId,
      difficultyId: initial.difficultyId,
      processingStatus: 'awaiting_upload',
      q: 'Ashtanga',
    };
    const collected: string[] = [];
    let cursor: string | undefined;
    for (let page = 0; page < 3; page++) {
      const result = await get(media)
        .query({ ...filter, limit: 1, ...(cursor ? { cursor } : {}) })
        .expect(200);
      expect(result.body.items).toHaveLength(1);
      const item = result.body.items[0];
      expect(item).toMatchObject({
        category: { id: initial.categoryId, name: 'Ashtanga category' },
        difficulty: { id: initial.difficultyId, name: 'Ashtanga difficulty' },
      });
      expect(item).not.toHaveProperty('description');
      collected.push(item.id as string);
      cursor = result.body.nextCursor as string | undefined;
      if (page < 2) expect(cursor).toEqual(expect.any(String));
    }
    expect(collected).toEqual(ids);
    expect(cursor ?? null).toBeNull();
    for (const excluded of [
      { categoryId: replacement.categoryId },
      { difficultyId: replacement.difficultyId },
      { processingStatus: 'ready' },
      { q: 'Nonexistent' },
    ]) {
      expect(
        (
          await get(media)
            .query({ ...filter, ...excluded })
            .expect(200)
        ).body.items,
      ).toEqual([]);
    }
    const path = media + '/' + ids[0];
    expect((await get(path).expect(200)).body.description).toBe('# Yoga\n\tBreathe');
    const edited = await write('patch', path, replacement).expect(200);
    expect(edited.body).toMatchObject({
      id: ids[0],
      title: replacement.title,
      description: replacement.description,
      instructorName: replacement.instructorName,
      category: { id: replacement.categoryId },
      difficulty: { id: replacement.difficultyId },
    });
    const before = await events();
    expect((await write('patch', path, replacement).expect(200)).body).toEqual(edited.body);
    expect(await events()).toEqual(before);
    expect(before.at(-1)?.action).toBe('media.update');
    const archivedAt = clock.now();
    await db
      .collection('media_assets')
      .updateOne({ _id: new ObjectId(ids[0]) }, { $set: { archivedAt, durationSeconds: 90 } });
    expect((await get(path).expect(200)).body).toMatchObject({
      archivedAt: archivedAt.toISOString(),
      durationSeconds: 90,
    });
  });

  it('FR-094 validates lengths, ids, cursors and unknown parameters', async () => {
    await write('post', categories, { name: 'a'.repeat(61), order: 0 }).expect(400);
    await write('post', difficulties, { name: 'a'.repeat(41), order: 0 }).expect(400);
    const body = await fixture('Validation');
    for (const invalid of [
      { title: 'a\u0000b' },
      { title: 'a'.repeat(151) },
      { description: 'a'.repeat(5001) },
      { instructorName: 'x' },
      { instructorName: 'a'.repeat(101) },
      { processingStatus: 'ready' },
    ]) {
      await write('post', media, { ...body, ...invalid }).expect(400);
    }
    await get(categories).query({ unknown: true }).expect(400);
    await get(media + '/bad-id').expect(404);
    const missing = new ObjectId().toHexString();
    await get(media + '/' + missing).expect(404);
    await write('patch', categories + '/' + missing, { name: 'Missing category' }).expect(404);
    await write('post', difficulties + '/' + missing + '/deactivate').expect(404);
    const malformedCursor = Buffer.from('{"id":"invalid"}').toString('base64url');
    await get(media).query({ cursor: malformedCursor }).expect(400);
    await write('patch', media + '/' + new ObjectId().toHexString(), body).expect(404);
    for (const query of [
      { cursor: 'bad' },
      { unexpected: 'true' },
      { limit: 0 },
      { limit: 101 },
      { q: 'x' },
    ]) {
      expect((await get(media).query(query).expect(400)).body.error.code).toBe('VALIDATION_FAILED');
    }
  });

  it('FR-093 rejects 12-character ids before looking up media, categories or difficulty levels', async () => {
    const input = await fixture('Strict ID');
    const invalidIds = ['zzzzzzzzzzzz', 'aaaaaaaaaaaa'];
    const repository = testApp.app.get(MediaRepository);
    const lookups = [
      jest.spyOn(repository, 'detail'),
      jest.spyOn(repository, 'findAsset'),
      jest.spyOn(repository, 'findTaxonomy'),
      jest.spyOn(repository, 'listMedia'),
      jest.spyOn(repository, 'lockActiveTaxonomy'),
    ];
    const isValid = ObjectId.isValid.bind(ObjectId);
    // API input must stay strict even if a BSON validator accepts legacy 12-character IDs.
    const permissiveValidator = jest
      .spyOn(ObjectId, 'isValid')
      .mockImplementation(
        (value) => (typeof value === 'string' && invalidIds.includes(value)) || isValid(value),
      );
    try {
      for (const value of invalidIds) {
        for (const response of [
          await get(media + '/' + value),
          await write('patch', media + '/' + value, { title: 'Updated lesson' }),
          await write('patch', categories + '/' + value, { order: 2 }),
          await write('patch', difficulties + '/' + value, { order: 2 }),
          await write('post', categories + '/' + value + '/deactivate'),
          await write('post', categories + '/' + value + '/reactivate'),
          await write('post', difficulties + '/' + value + '/deactivate'),
          await write('post', difficulties + '/' + value + '/reactivate'),
          await get(media).query({ categoryId: value }),
          await get(media).query({ difficultyId: value }),
        ]) {
          expect(response.status).toBe(404);
          expect(response.body.error.code).toBe('NOT_FOUND');
        }
        for (const [key, code] of [
          ['categoryId', 'CATEGORY_NOT_FOUND'],
          ['difficultyId', 'DIFFICULTY_NOT_FOUND'],
        ] as const) {
          const response = await write('post', media, { ...input, [key]: value }).expect(422);
          expect(response.body.error.code).toBe(code);
        }
      }
      for (const lookup of lookups) expect(lookup).not.toHaveBeenCalled();
    } finally {
      permissiveValidator.mockRestore();
      for (const lookup of lookups) lookup.mockRestore();
    }
  });

  it('FR-115 rolls back media and audit together and excludes user text from logs', async () => {
    const input = {
      ...(await fixture('Logging')),
      title: secretText,
      description: secretText,
      instructorName: secretText,
    };
    const initial = await events();
    const audit = testApp.app.get(AuditService);
    const record = audit.record.bind(audit);
    const failure = jest.spyOn(audit, 'record').mockImplementationOnce(async (...args) => {
      await record(...args);
      throw new Error('Injected rollback');
    });
    try {
      await write('post', media, input).expect(500);
      expect(await db.collection('media_assets').countDocuments({ title: secretText })).toBe(0);
      expect(await events()).toEqual(initial);
    } finally {
      failure.mockRestore();
    }
    await write('post', media, input).expect(201);
    await get(media).query({ q: secretText }).expect(200);
    expect(testApp.logs.text()).not.toContain(secretText);
    expect(JSON.stringify((await events()).slice(initial.length))).not.toContain(secretText);
    expect((await events()).slice(initial.length).map((event) => event.action)).toEqual(['media.create']);
  });

  it('FR-093 and FR-105 guard every admin media route and expose no student media list', async () => {
    const id = new ObjectId().toHexString();
    for (const [method, path] of [
      ...[categories, difficulties].flatMap(
        (path) =>
          [
            ['get', path],
            ['post', path],
            ['patch', path + '/' + id],
            ['post', path + '/' + id + '/deactivate'],
            ['post', path + '/' + id + '/reactivate'],
          ] as const,
      ),
      ['get', media],
      ['get', media + '/' + id],
      ['post', media],
      ['patch', media + '/' + id],
      ['delete', media + '/' + id],
    ] as const) {
      await server()[method](path).expect(401);
      await server()[method](path).set('Cookie', viewerCookie).expect(403);
      if (method !== 'get') await server()[method](path).set('Cookie', cookie).expect(403);
    }
    await server().get('/v1/media').expect(404);
    await server()
      .delete(media + '/' + id)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(401);
  });

  it('FR-094, FR-100, FR-101 and FR-103 upload through HTTP, resume, validate MP4 and serve a signed range', async () => {
    const body = await fixture('Task 19 round two HTTP');
    const created = await write('post', media, body).expect(201);
    const id = created.body.id as string;
    const bytes = Buffer.from([0, 0, 0, 12, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
    await write('post', `${media}/${id}/upload`, {
      fileName: 'lesson.mp4',
      sizeBytes: bytes.length,
      contentType: 'video/mp4',
    }).expect(201);
    const links = await write('post', `${media}/${id}/upload/part-urls`, { partNumbers: [1] }).expect(200);
    const partPath = new URL(links.body.parts[0].url).pathname;
    const uploaded = await server().put(partPath).send(bytes).expect(200);
    const resumed = await get(`${media}/${id}/upload`).expect(200);
    expect(resumed.body.uploadedParts).toHaveLength(1);
    await write('post', `${media}/${id}/upload/complete`, {
      parts: [{ partNumber: 1, etag: uploaded.headers.etag }],
    }).expect(200);
    expect((await get(`${media}/${id}`).expect(200)).body.processingStatus).toBe('processing');

    const storage = testApp.app.get(LocalDiskStorage);
    const objectKey = 'sources/range-test/large.mp4';
    const put = await storage.signPutObject(objectKey, 'video/mp4', 4096, 60);
    const putResponse = await server()
      .put(new URL(put.url).pathname)
      .send(Buffer.alloc(2048, 0x61))
      .expect(200);
    expect(putResponse.headers.etag).toMatch(/^"[a-f0-9]{64}"$/);
    const getLink = await storage.signGetObject(objectKey, 60);
    const ranged = await server()
      .get(new URL(getLink.url).pathname)
      .set('Range', 'bytes=1024-1535')
      .expect(206);
    expect(ranged.headers['content-length']).toBe('512');
    expect(ranged.body).toHaveLength(512);
  });

  it('FR-100 rejects invalid part lists before storage completion and maps missing parts to 422', async () => {
    const body = await fixture('Task 19 invalid parts');
    const created = await write('post', media, body).expect(201);
    const id = created.body.id as string;
    await write('post', `${media}/${id}/upload`, {
      fileName: 'lesson.mp4',
      sizeBytes: 64 * 1024 * 1024 + 1,
      contentType: 'video/mp4',
    }).expect(201);
    await write('post', `${media}/${id}/upload/complete`, {
      parts: [{ partNumber: 2, etag: '"bad"' }],
    }).expect(422);
  });

  it('FR-100 rejects expired, altered and wrong-operation storage tokens, oversized PUTs and bad ranges over HTTP', async () => {
    const storage = testApp.app.get(LocalDiskStorage);
    const key = `sources/http-edge/${new ObjectId().toHexString()}.mp4`;
    const expired = await storage.signPutObject(key, 'video/mp4', 3, -1);
    await server().put(new URL(expired.url).pathname).send(Buffer.from('x')).expect(403);
    const valid = await storage.signPutObject(key, 'video/mp4', 3, 60);
    const altered = new URL(valid.url);
    const token = altered.pathname.split('/').pop()!;
    altered.pathname = altered.pathname.replace(
      token,
      token.slice(0, -1) + (token.endsWith('a') ? 'b' : 'a'),
    );
    await server().put(altered.pathname).send(Buffer.from('x')).expect(403);
    const getLink = await storage.signGetObject(key, 60);
    await server().put(new URL(getLink.url).pathname).send(Buffer.from('x')).expect(403);
    await server().put(new URL(valid.url).pathname).send(Buffer.from('four')).expect(413);
    expect(await storage.headObject(key)).toBeNull();
    const stored = await storage.signPutObject(key, 'video/mp4', 4, 60);
    await server().put(new URL(stored.url).pathname).send(Buffer.from('four')).expect(200);
    const read = await storage.signGetObject(key, 60);
    await server().get(new URL(read.url).pathname).set('Range', 'bytes=99-100').expect(416);
  });

  it('FR-100 and FR-103 expose every upload transition, retry, abort, wrong-state and deleted-media conflict over HTTP', async () => {
    const body = await fixture('Task 19 transitions');
    const created = await write('post', media, body).expect(201);
    const id = created.body.id as string;
    await write('post', `${media}/${id}/upload`, {
      fileName: 'lesson.mp4',
      sizeBytes: 12,
      contentType: 'video/mp4',
    }).expect(201);
    expect((await get(`${media}/${id}`).expect(200)).body.processingStatus).toBe('uploading');
    expect(
      (
        await server()
          .delete(`${media}/${id}`)
          .set('Cookie', cookie)
          .set('X-CSRF-Token', csrf)
          .set('X-Reauth-Token', 'media-owner-reauth')
          .expect(409)
      ).body.error.code,
    ).toBe('MEDIA_UPLOAD_IN_PROGRESS');
    expect(
      (
        await write('post', `${media}/${id}/upload`, {
          fileName: 'lesson.mp4',
          sizeBytes: 12,
          contentType: 'video/mp4',
        }).expect(409)
      ).body.error.code,
    ).toBe('INVALID_STATE');
    await server()
      .delete(`${media}/${id}/upload`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .expect(200);
    expect((await get(`${media}/${id}`).expect(200)).body.processingStatus).toBe('awaiting_upload');
    await write('post', `${media}/${id}/upload`, {
      fileName: 'lesson.mp4',
      sizeBytes: 12,
      contentType: 'video/mp4',
    }).expect(201);
    const deleted = await write('post', media, await fixture('Task 19 deleted')).expect(201);
    const deletedId = deleted.body.id as string;
    await db
      .collection('media_assets')
      .updateOne({ _id: new ObjectId(deletedId) }, { $set: { deletedAt: clock.now() } });
    expect(
      (
        await write('post', `${media}/${deletedId}/upload`, {
          fileName: 'lesson.mp4',
          sizeBytes: 12,
          contentType: 'video/mp4',
        }).expect(409)
      ).body.error.code,
    ).toBe('MEDIA_DELETED');
  });

  it('FR-094 accepts JPEG and PNG thumbnails, rejects GIF, renamed MP4 and oversized data, deletes old objects and serves signed links', async () => {
    const storage = testApp.app.get(LocalDiskStorage);
    const body = await fixture('Task 19 thumbnails');
    const created = await write('post', media, body).expect(201);
    const id = created.body.id as string;
    const jpeg = await write('post', `${media}/${id}/thumbnail`, {
      contentType: 'image/jpeg',
      sizeBytes: 3,
    }).expect(200);
    await server()
      .put(new URL(jpeg.body.url).pathname)
      .send(Buffer.from([0xff, 0xd8, 0xff]))
      .expect(200);
    const completed = await write('post', `${media}/${id}/thumbnail/complete`).expect(200);
    expect(completed.body.thumbnailUrl).toMatch(/^http/);
    await server().get(new URL(completed.body.thumbnailUrl).pathname).expect(200);
    const png = await write('post', `${media}/${id}/thumbnail`, {
      contentType: 'image/png',
      sizeBytes: 8,
    }).expect(200);
    const oldAsset = await db
      .collection<{ thumbnailKey?: string }>('media_assets')
      .findOne({ _id: new ObjectId(id) });
    await server()
      .put(new URL(png.body.url).pathname)
      .send(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))
      .expect(200);
    await write('post', `${media}/${id}/thumbnail/complete`).expect(200);
    await expect(storage.headObject(oldAsset!.thumbnailKey!)).resolves.toBeNull();
    for (const input of [
      { contentType: 'image/gif', sizeBytes: 10 },
      { contentType: 'image/jpeg', sizeBytes: 2 * 1024 * 1024 + 1 },
    ]) {
      await write('post', `${media}/${id}/thumbnail`, input).expect(422);
    }
    const renamed = await write('post', `${media}/${id}/thumbnail`, {
      contentType: 'image/jpeg',
      sizeBytes: 12,
    }).expect(200);
    await server().put(new URL(renamed.body.url).pathname).send(Buffer.from('0000ftypisom')).expect(200);
    await write('post', `${media}/${id}/thumbnail/complete`).expect(422);
  });

  it('FR-100 starts one concurrent upload session and returns one 409 for the loser', async () => {
    const created = await write('post', media, await fixture('Task 19 concurrent')).expect(201);
    const id = created.body.id as string;
    const results = await Promise.all([
      write('post', `${media}/${id}/upload`, {
        fileName: 'lesson.mp4',
        sizeBytes: 12,
        contentType: 'video/mp4',
      }),
      write('post', `${media}/${id}/upload`, {
        fileName: 'lesson.mp4',
        sizeBytes: 12,
        contentType: 'video/mp4',
      }),
    ]);
    expect(results.map((result) => result.status).sort()).toEqual([201, 409]);
    expect((await get(`${media}/${id}/upload`).expect(200)).body.id).toBeTruthy();
  });

  it('FR-100 expires an upload idempotently and records one system audit event', async () => {
    const created = await write('post', media, await fixture('Task 19 expiry')).expect(201);
    const id = created.body.id as string;
    await write('post', `${media}/${id}/upload`, {
      fileName: 'lesson.mp4',
      sizeBytes: 12,
      contentType: 'video/mp4',
    }).expect(201);
    await db
      .collection('media_uploads')
      .updateOne({ mediaId: new ObjectId(id), status: 'active' }, { $set: { expiresAt: new Date(0) } });
    const job = testApp.app.get(MediaUploadExpiryJob);
    const context = { jobId: 'task19-expiry', attempt: 1, heartbeat: () => Promise.resolve() };
    expect(await job.handle({ day: '2026-12-22' }, context)).toEqual({ expired: 1 });
    expect(await job.handle({ day: '2026-12-22' }, context)).toEqual({ expired: 0 });
    expect((await get(`${media}/${id}`).expect(200)).body.processingStatus).toBe('awaiting_upload');
    expect((await events()).filter((event) => event.action === 'media.upload_expire')).toHaveLength(1);
  });

  it('FR-093 migration 0010 registers the media indexes and reruns cleanly', async () => {
    const migration = MIGRATIONS.find((item) => item.version === '0010');
    expect(migration).toBeDefined();
    await migration?.up(db);
    for (const taxonomy of ['video_categories', 'difficulty_levels']) {
      expect(await db.collection(taxonomy).indexes()).toEqual(
        expect.arrayContaining([expect.objectContaining({ key: { nameKey: 1 }, unique: true })]),
      );
    }
    expect(await db.collection('media_assets').indexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { processingStatus: 1, createdAt: -1 } }),
        expect.objectContaining({ key: { categoryId: 1 } }),
        expect.objectContaining({ key: { difficultyId: 1 } }),
        expect.objectContaining({ weights: { title: 1 } }),
      ]),
    );
  });

  it('FR-100 migration 0013 registers, reruns and rolls down media upload indexes', async () => {
    const migration = MIGRATIONS.find((entry) => entry.version === '0013');
    expect(migration?.name).toBe('media-uploads');
    await migration!.up(db);
    expect(await db.collection('media_uploads').indexes()).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ key: { mediaId: 1 }, unique: true }),
        expect.objectContaining({ key: { status: 1, expiresAt: 1 } }),
      ]),
    );
    await migration!.up(db);
    await migration!.down(db);
    expect(await db.listCollections({ name: 'media_uploads' }).hasNext()).toBe(false);
    await migration!.up(db);
  });

  it('FR-095 serializes active-reference checks against concurrent deactivation', async () => {
    const input = await fixture('Concurrency');
    const reachedInsert = barrier();
    const reachedDeactivate = barrier();
    const releaseInsert = barrier();
    const insertOne = Collection.prototype.insertOne;
    const updateOne = Collection.prototype.updateOne;
    let entered = false;
    const insertHook = jest.spyOn(Collection.prototype, 'insertOne').mockImplementation(async function (
      this: Collection,
      doc,
      options,
    ) {
      if (this.collectionName === 'media_assets' && !entered) {
        entered = true;
        reachedInsert.resolve();
        await releaseInsert.promise;
      }
      return insertOne.call(this, doc, options);
    });
    const updateHook = jest.spyOn(Collection.prototype, 'updateOne').mockImplementation(function (
      this: Collection,
      filter,
      update,
      options,
    ) {
      if (
        this.collectionName === 'video_categories' &&
        '$set' in update &&
        update.$set?.status === 'inactive'
      ) {
        reachedDeactivate.resolve();
      }
      return updateOne.call(this, filter, update, options);
    });
    try {
      const create = write('post', media, input).then((result) => result);
      expect(
        await Promise.race([
          reachedInsert.promise.then(() => 'insert'),
          create.then((result) => result.status),
        ]),
      ).toBe('insert');
      const deactivate = write('post', categories + '/' + input.categoryId + '/deactivate').then(
        (result) => result,
      );
      expect(
        await Promise.race([
          reachedDeactivate.promise.then(() => 'update'),
          deactivate.then((result) => result.status),
        ]),
      ).toBe('update');
      releaseInsert.resolve();
      const [created, deactivated] = await Promise.all([create, deactivate]);
      expect(deactivated.status).toBe(200);
      expect(deactivated.body.status).toBe('inactive');
      expect([201, 422]).toContain(created.status);
      if (created.status === 201) {
        const recent = (await events()).slice(-2);
        expect(recent.map((event) => event.action)).toEqual(['media.create', 'video_category.deactivate']);
        expect((await get(media + '/' + (created.body.id as string)).expect(200)).body.id).toBe(
          created.body.id,
        );
      } else {
        expect(created.body.error.code).toBe('CATEGORY_NOT_FOUND');
        expect(await db.collection('media_assets').countDocuments({ title: input.title })).toBe(0);
      }
    } finally {
      releaseInsert.resolve();
      insertHook.mockRestore();
      updateHook.mockRestore();
    }
  });

  it('FR-093 exposes typed OpenAPI responses and documented errors', () => {
    const { paths } = buildOpenApiDocument(testApp.app);
    for (const path of [categories, difficulties, media, media + '/{id}']) {
      expect(paths[path]?.get?.responses).toMatchObject({
        200: { content: { 'application/json': { schema: expect.any(Object) } } },
        401: expect.any(Object),
        403: expect.any(Object),
      });
    }
    expect(paths[media]?.post?.responses).toHaveProperty('422');
    expect(paths[media + '/{id}']?.patch?.responses).toHaveProperty('404');
    expect(paths['/v1/media']).toBeUndefined();
  });

  it('FR-093 seeds the dev content once with owner provenance and refuses production', async () => {
    const run = (APP_ENV: string) =>
      spawnSync(
        process.execPath,
        ['node_modules/ts-node/dist/bin.js', '--transpile-only', 'scripts/dev/seed-media.ts'],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            APP_ENV,
            MONGODB_URI: mongoTestUri(),
            MONGODB_DB: db.databaseName,
            FIREBASE_PROJECT_ID: 'yoga-test',
            FIREBASE_CREDENTIALS_JSON: '',
            FIREBASE_AUTH_EMULATOR_HOST: '',
            STAFF_CSRF_SECRET: 'test-only-'.repeat(4),
            STORAGE_DRIVER: 'local',
            LOCAL_STORAGE_ROOT: join(tmpdir(), 'yoga-test-storage'),
            STORAGE_SIGNING_SECRET: 'test-storage-signing-secret-0123456789012345',
            STORAGE_PUBLIC_BASE_URL: 'http://127.0.0.1:3000',
          },
        },
      );
    const production = run('prod');
    expect(production.stderr).toContain('only available in dev or test');
    expect(production.status).toBe(2);
    const before = (await events()).length;
    const first = run('test');
    expect(first.stdout).toContain('Seeded 3 categories, 3 difficulty levels and 3 media assets');
    expect(first.status).toBe(0);
    const second = run('test');
    expect(second.stdout).toContain('Seeded 0 categories, 0 difficulty levels and 0 media assets');
    expect(second.status).toBe(0);
    const owner = await db.collection('staff_accounts').findOne({ isOwner: true });
    const seeded = await db
      .collection('media_assets')
      .find({ title: /^DEV PLACEHOLDER/ })
      .toArray();
    expect(seeded).toHaveLength(3);
    expect(seeded.every((asset) => owner?._id.equals(asset.createdBy as ObjectId))).toBe(true);
    const seedEvents = (await events()).slice(before);
    expect(seedEvents).toHaveLength(9);
    expect(seedEvents.every((event) => event.actor.type === 'cli')).toBe(true);
    const client = testApp.app.get<MongoClient>(MONGO_CLIENT);
    const seedDb = client.db(uniqueDbName('media-seed-owner'));
    const seed = new MediaService(
      new MediaRepository(seedDb),
      new TransactionRunner(client),
      clock,
      new AuditService(new AuditRepository(seedDb), clock),
    );
    try {
      await new MigrationRunner(seedDb, MIGRATIONS, () => clock.now()).up();
      await expect(seed.seedDevMedia()).rejects.toMatchObject({ code: 'DEV_MEDIA_OWNER_REQUIRED' });
      if (!owner) throw new Error('Expected staff owner fixture');
      await seedDb.collection('staff_accounts').insertOne(owner);
      expect(await seed.seedDevMedia()).toEqual({ categories: 3, difficulties: 3, assets: 3 });
      expect(await seed.seedDevMedia()).toEqual({ categories: 0, difficulties: 0, assets: 0 });
    } finally {
      await seedDb.dropDatabase();
    }
  }, 30_000);
});
