import { Controller, Get, INestApplication } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import request from 'supertest';
import type { Db } from 'mongodb';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import type { VerifiedIdentity } from '../../src/modules/identity/verified-identity';
import { createTestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';
import { StudentAuth } from '../../src/modules/access/access.decorators';

@Controller('student-guard-review-probe')
@StudentAuth()
class ClassLevelStudentProbeController {
  @Get('class-protected')
  probe() {
    return { ok: true };
  }
}

describe('Student guard, profile, phone change and logout (FR-003, FR-005, FR-006)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let database: Db;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-16T00:00:00.000Z');
  const accountId = new ObjectId();
  const uid = `guard-${accountId.toHexString()}`;
  const phone = '+919876543210';
  const firebaseToken = 'firebase-guard-token-1';
  let signInCount = 0;

  function identity(overrides: Partial<VerifiedIdentity> = {}): VerifiedIdentity {
    return {
      uid,
      signInProvider: 'phone',
      phoneNumber: phone,
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 3600_000),
      ...overrides,
    };
  }

  async function signIn(deviceId: string) {
    signInCount += 1;
    const firebaseToken = `firebase-guard-token-${signInCount}`;
    fake.register(firebaseToken, identity());
    const response = await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: firebaseToken, deviceId })
      .expect(201);
    return { sessionToken: response.body.sessionToken as string, firebaseToken };
  }

  function protectedRequest(
    method: 'get' | 'patch' | 'post' | 'delete',
    path: string,
    sessionToken: string,
    firebaseToken = 'firebase-guard-token-1',
  ) {
    return request(app.getHttpServer())
      [method](path)
      .set('Authorization', `Bearer ${sessionToken}`)
      .set('X-Firebase-Token', firebaseToken);
  }

  beforeAll(async () => {
    ({ app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('student-guard') },
      controllers: [ClassLevelStudentProbeController],
      override: (builder) => {
        fake = new FakeIdentityVerifier();
        return builder
          .overrideProvider(IdentityVerifier)
          .useValue(fake)
          .overrideProvider(Clock)
          .useValue(clock);
      },
    }));
    database = app.get<Db>(MONGO_DB);
    await database.collection('student_accounts').insertOne({
      _id: accountId,
      firebaseUid: uid,
      phoneNumber: phone,
      fullName: 'Student Name',
      email: 'student@example.test',
      dateOfBirth: '2000-01-01',
      gender: 'other',
      status: 'active',
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    await database.collection('policy_documents').insertMany(
      ['terms', 'privacy', 'refund', 'health_disclaimer', 'parental_consent'].map((type) => ({
        _id: new ObjectId(),
        type,
        version: 1,
        title: type,
        body: type,
        status: 'published',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        publishedAt: clock.now(),
      })),
    );
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('FR-003 returns the profile and rejects the old device after replacement', async () => {
    const first = await signIn('device-a-1234');
    const second = await signIn('device-b-1234');
    await protectedRequest('get', '/v1/me', first.sessionToken, first.firebaseToken)
      .expect(401)
      .expect((response) => expect(response.body.error.code).toBe('SESSION_REPLACED'));
    await protectedRequest('get', '/v1/me', second.sessionToken, second.firebaseToken)
      .expect(200)
      .expect((response) => expect(response.body).toMatchObject({ id: accountId.toHexString() }));
  });

  it.each([
    ['missing bearer', undefined, firebaseToken, 'STUDENT_SESSION_INVALID'],
    ['malformed bearer', 'Bearer bad token', firebaseToken, 'STUDENT_SESSION_INVALID'],
    ['missing Firebase token', 'valid-session', undefined, 'ID_TOKEN_MISSING'],
    ['invalid Firebase token', 'valid-session', 'unknown', 'ID_TOKEN_INVALID'],
  ])('FR-003 guard rejects %s', async (_label, authorization, firebase, code) => {
    if (authorization === 'valid-session') {
      const signed = await signIn(`device-guard-${signInCount}`);
      authorization = `Bearer ${signed.sessionToken}`;
    }
    const testRequest = request(app.getHttpServer()).get('/v1/me');
    if (authorization) testRequest.set('Authorization', authorization);
    if (firebase) testRequest.set('X-Firebase-Token', firebase);
    await testRequest.expect(401).expect((response) => expect(response.body.error.code).toBe(code));
  });

  it('FR-003 class-level StudentAuth rejects a request without tokens', async () => {
    await request(app.getHttpServer()).get('/v1/student-guard-review-probe/class-protected').expect(401);
  });

  it('FR-005 updates profile fields and makes a no-op without a write', async () => {
    const { sessionToken: session } = await signIn('device-profile-1');
    await protectedRequest('patch', '/v1/me', session)
      .send({ fullName: 'Updated Name', email: 'updated@example.test', gender: 'female' })
      .expect(200);
    await protectedRequest('patch', '/v1/me', session)
      .send({ fullName: 'Updated Name', email: 'updated@example.test', gender: 'female' })
      .expect(200);
  });

  it('FR-006 requires current parental consent when a birth-date edit makes the student a minor', async () => {
    const { sessionToken: session } = await signIn('device-profile-2');
    await protectedRequest('patch', '/v1/me', session)
      .send({ dateOfBirth: '2010-12-16' })
      .expect(400)
      .expect((response) => expect(response.body.error.code).toBe('PARENTAL_CONSENT_REQUIRED'));
    await protectedRequest('patch', '/v1/me', session)
      .send({ dateOfBirth: '2010-12-16', parentalConsent: { version: 1, accepted: true } })
      .expect(200);
  });

  it('FR-005 changes phone with a fresh token and logout invalidates the session', async () => {
    const { sessionToken: session } = await signIn('device-phone-1');
    const newToken = 'firebase-phone-change';
    fake.register(newToken, identity({ phoneNumber: '+919876543211' }));
    await protectedRequest('post', '/v1/me/phone', session).send({ idToken: newToken }).expect(200);
    await protectedRequest('delete', '/v1/auth/student/sessions/current', session).expect(204);
    await protectedRequest('get', '/v1/me', session).expect(401);
  });
});
