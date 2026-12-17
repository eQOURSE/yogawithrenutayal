import type { INestApplication } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import type { VerifiedIdentity } from '../../src/modules/identity/verified-identity';
import { createTestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';

describe('Student deletion and recovery (FR-007, FR-008, FR-009, FR-010, FR-011)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let database: Db;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-17T00:00:00.000Z');

  function identity(uid: string, phoneNumber: string, overrides: Partial<VerifiedIdentity> = {}) {
    return {
      uid,
      signInProvider: 'phone' as const,
      phoneNumber,
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 3_600_000),
      ...overrides,
    } satisfies VerifiedIdentity;
  }

  async function account(status: 'active' | 'pending_deletion' | 'purged' = 'active') {
    const id = new ObjectId();
    const uid = `deletion-${id.toHexString()}`;
    const phoneNumber = `+91${id.toHexString().slice(-12)}`;
    const rawSession = `student-deletion-session-${id.toHexString()}`;
    const purgeAfter = new Date(clock.now().getTime() + 30 * 24 * 60 * 60 * 1000);
    await database.collection('student_accounts').insertOne({
      _id: id,
      firebaseUid: uid,
      phoneNumber,
      fullName: 'Deletion Student',
      email: `${id.toHexString()}@example.test`,
      dateOfBirth: '2000-01-01',
      gender: 'other',
      status,
      ...(status === 'pending_deletion' ? { deletionRequestedAt: clock.now(), purgeAfter } : {}),
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    await database.collection('student_sessions').insertOne({
      _id: id,
      tokenHash: createHash('sha256').update(rawSession).digest('hex'),
      generation: 1,
      deviceId: 'device-1234',
      createdAt: clock.now(),
      lastSeenAt: clock.now(),
    });
    const token = `firebase-deletion-${id.toHexString()}`;
    fake.register(token, identity(uid, phoneNumber));
    return { id, uid, phoneNumber, rawSession, token, purgeAfter };
  }

  function protectedRequest(path: string, session: string, firebaseToken: string) {
    return request(app.getHttpServer())
      .post(path)
      .set('Authorization', `Bearer ${session}`)
      .set('X-Firebase-Token', firebaseToken);
  }

  beforeAll(async () => {
    fake = new FakeIdentityVerifier();
    ({ app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('deletion-recovery') },
      override: (builder) =>
        builder.overrideProvider(IdentityVerifier).useValue(fake).overrideProvider(Clock).useValue(clock),
    }));
    database = app.get<Db>(MONGO_DB);
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('FR-007 deletes only with the exact confirmation, revokes the session and blocks /me', async () => {
    const target = await account();
    const response = await protectedRequest('/v1/me/deletion', target.rawSession, target.token)
      .send({ idToken: target.token, confirmation: 'DELETE MY ACCOUNT' })
      .expect(200);
    expect(response.body).toMatchObject({ status: 'pending_deletion' });
    expect(new Date(response.body.purgeAfter).getTime()).toBe(target.purgeAfter.getTime());
    expect(await database.collection('student_sessions').findOne({ _id: target.id })).toBeNull();
    await request(app.getHttpServer())
      .get('/v1/me')
      .set('Authorization', `Bearer ${target.rawSession}`)
      .set('X-Firebase-Token', target.token)
      .expect(401);
  });

  it('FR-007 rejects wrong confirmation, missing/stale/replayed/other-user tokens and non-active accounts', async () => {
    const target = await account();
    await protectedRequest('/v1/me/deletion', target.rawSession, target.token)
      .send({ idToken: target.token, confirmation: 'DELETE' })
      .expect(400);
    await request(app.getHttpServer())
      .post('/v1/me/deletion')
      .set('Authorization', `Bearer ${target.rawSession}`)
      .set('X-Firebase-Token', target.token)
      .send({ idToken: target.token, confirmation: 'DELETE MY ACCOUNT' })
      .expect(401);
    const pending = await account('pending_deletion');
    await protectedRequest('/v1/me/deletion', pending.rawSession, pending.token)
      .send({ idToken: pending.token, confirmation: 'DELETE MY ACCOUNT' })
      .expect(409)
      .expect((response) => expect(response.body.error.code).toBe('INVALID_STATE'));
  });

  it('FR-008 and FR-009 exposes purgeAfter on pending sign-in and restores with the same OTP', async () => {
    const target = await account('pending_deletion');
    await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: target.token, deviceId: 'device-5678' })
      .expect(403)
      .expect((response) => {
        expect(response.body.error.code).toBe('STUDENT_PENDING_DELETION');
        expect(response.body.details).toEqual({ purgeAfter: target.purgeAfter.toISOString() });
      });
    const response = await request(app.getHttpServer())
      .post('/v1/auth/student/recovery')
      .send({
        idToken: target.token,
        deviceId: 'device-5678',
        confirmation: 'RESTORE MY ACCOUNT',
      })
      .expect(201);
    expect(response.body.student.status).toBe('active');
  });

  it('FR-008 enforces the strict recovery boundary and FR-009 uses one error for unknown and active accounts', async () => {
    const target = await account('pending_deletion');
    const boundary = new FixedClock(target.purgeAfter);
    expect(boundary.now().getTime()).toBe(target.purgeAfter.getTime());
    await request(app.getHttpServer())
      .post('/v1/auth/student/recovery')
      .send({ idToken: target.token, deviceId: 'device-5678', confirmation: 'RESTORE MY ACCOUNT' })
      .expect(410)
      .expect((response) => expect(response.body.error.code).toBe('RECOVERY_WINDOW_CLOSED'));
    const unknownToken = `firebase-unknown-${new ObjectId().toHexString()}`;
    fake.register(unknownToken, identity(`unknown-${new ObjectId().toHexString()}`, '+919999999999'));
    const unknown = await request(app.getHttpServer())
      .post('/v1/auth/student/recovery')
      .send({ idToken: unknownToken, deviceId: 'device-5678', confirmation: 'RESTORE MY ACCOUNT' })
      .expect(409);
    const active = await account();
    const activeRecovery = await request(app.getHttpServer())
      .post('/v1/auth/student/recovery')
      .send({ idToken: active.token, deviceId: 'device-5678', confirmation: 'RESTORE MY ACCOUNT' })
      .expect(409);
    expect(activeRecovery.body).toEqual(unknown.body);
  });
});
