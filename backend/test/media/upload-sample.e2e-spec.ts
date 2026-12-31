import { open, stat, truncate, unlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ObjectId, type Db } from 'mongodb';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp, type TestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { uploadSample } from '../../scripts/dev/upload-sample';

const MP4_HEADER = Buffer.from([0x00, 0x00, 0x00, 0x0c, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);
const PART_SIZE = 64 * 1024 ** 2;

describe('FR-101 dev:upload-sample', () => {
  let testApp: TestApp;
  let db: Db;
  let port: number;
  const clock = new FixedClock('2026-12-22T01:00:00.000Z');
  const fake = new FakeIdentityVerifier();

  beforeAll(async () => {
    testApp = await createTestApp({
      override: (builder) =>
        builder.overrideProvider(IdentityVerifier).useValue(fake).overrideProvider(Clock).useValue(clock),
    });
    db = testApp.app.get<Db>(MONGO_DB);
    const staffId = new ObjectId();
    await db.collection('staff_accounts').insertOne({
      _id: staffId,
      firebaseUid: 'upload-sample-owner',
      phoneNumber: '+919000000099',
      displayName: 'Upload Sample Owner',
      status: 'active',
      isSuperAdmin: true,
      isOwner: true,
      roleIds: [],
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    fake.register('upload-sample-owner', {
      uid: 'upload-sample-owner',
      signInProvider: 'phone',
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date('2026-12-22T02:00:00.000Z'),
    });
    await testApp.app.listen(0, '127.0.0.1');
    const address = testApp.app.getHttpServer().address();
    if (!address || typeof address === 'string') throw new Error('Test server did not expose a port');
    port = address.port;
  });

  afterAll(async () => {
    await testApp?.app.close();
    await testApp?.dropDatabase();
  });

  it.each([
    ['one-part', 1],
    ['three-part', 3],
  ])('FR-101 resumes %s files and completes processing', async (_name, partCount) => {
    const initialToken = `upload-sample-owner-initial-${partCount}`;
    const scriptToken = `upload-sample-owner-script-${partCount}`;
    for (const token of [initialToken, scriptToken])
      fake.register(token, {
        uid: 'upload-sample-owner',
        signInProvider: 'phone',
        emailVerified: false,
        authTime: clock.now(),
        issuedAt: clock.now(),
        expiresAt: new Date('2026-12-22T02:00:00.000Z'),
      });
    const fetchImpl = (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input : input.url);
      if (url.hostname === '127.0.0.1' && url.port === '3000') url.port = String(port);
      return fetch(url, init);
    };
    const request = (path: string, init: RequestInit = {}) =>
      fetchImpl(`http://127.0.0.1:${port}${path}`, init);
    const signIn = await request('/v1/admin/auth/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: initialToken }),
    });
    const cookie = signIn.headers.get('set-cookie')?.split(';', 1)[0] ?? '';
    const csrf = ((await signIn.json()) as { csrfToken: string }).csrfToken;
    const headers = { Cookie: cookie, 'X-CSRF-Token': csrf, 'content-type': 'application/json' };
    const category = await request('/v1/admin/video-categories', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Sample category ${partCount}`, order: partCount }),
    });
    const difficulty = await request('/v1/admin/difficulty-levels', {
      method: 'POST',
      headers,
      body: JSON.stringify({ name: `Sample difficulty ${partCount}`, order: partCount }),
    });
    const media = await request('/v1/admin/media', {
      method: 'POST',
      headers,
      body: JSON.stringify({
        title: `Upload sample ${partCount}`,
        description: 'FR-101 upload sample',
        categoryId: ((await category.json()) as { id: string }).id,
        difficultyId: ((await difficulty.json()) as { id: string }).id,
        instructorName: 'Test Instructor',
      }),
    });
    const mediaId = ((await media.json()) as { id: string }).id;
    const filePath = join(tmpdir(), `fr101-upload-${partCount}.mp4`);
    const size = partCount === 1 ? MP4_HEADER.length : PART_SIZE * 2 + MP4_HEADER.length;
    await writeFile(filePath, Buffer.alloc(0));
    await truncate(filePath, size);
    const handle = await open(filePath, 'r+');
    try {
      await handle.write(MP4_HEADER, 0, MP4_HEADER.length, 0);
    } finally {
      await handle.close();
    }
    try {
      const result = await uploadSample(
        ['--media', mediaId, '--file', filePath, '--base-url', `http://127.0.0.1:${port}`],
        {
          config: { PORT: port },
          email: 'owner@example.test',
          password: 'test-password',
          fetchImpl,
          getStaffIdToken: () => Promise.resolve(scriptToken),
        },
      );
      expect(result.processingStatus).toBe('processing');
      expect((await stat(filePath)).size).toBe(size);
    } finally {
      await unlink(filePath).catch(() => undefined);
    }
  });
});
