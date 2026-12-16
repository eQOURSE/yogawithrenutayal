import { INestApplication } from '@nestjs/common';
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

describe('Student registration and single-device sessions (FR-001, FR-002, FR-003, FR-004, FR-006, FR-131)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let database: Db;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-16T00:00:00.000Z');
  const uid = `student-${new ObjectId().toHexString()}`;
  const phone = '+919876543210';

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

  beforeAll(async () => {
    ({ app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('students') },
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
    await database.collection('policy_documents').insertMany([
      {
        _id: new ObjectId(),
        type: 'terms',
        version: 1,
        title: 'Terms',
        body: 'Terms',
        status: 'published',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        publishedAt: clock.now(),
      },
      {
        _id: new ObjectId(),
        type: 'privacy',
        version: 2,
        title: 'Privacy',
        body: 'Privacy',
        status: 'published',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        publishedAt: clock.now(),
      },
      {
        _id: new ObjectId(),
        type: 'refund',
        version: 1,
        title: 'Refund',
        body: 'Refund',
        status: 'published',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        publishedAt: clock.now(),
      },
      {
        _id: new ObjectId(),
        type: 'health_disclaimer',
        version: 3,
        title: 'Health',
        body: 'Health',
        status: 'published',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        publishedAt: clock.now(),
      },
      {
        _id: new ObjectId(),
        type: 'parental_consent',
        version: 4,
        title: 'Consent',
        body: 'Consent',
        status: 'published',
        createdAt: clock.now(),
        updatedAt: clock.now(),
        publishedAt: clock.now(),
      },
    ]);
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('FR-131 returns current registration requirements with cache headers', async () => {
    const response = await request(app.getHttpServer())
      .get('/v1/auth/student/registration-requirements')
      .expect(200);
    expect(response.headers['cache-control']).toContain('max-age=300');
    expect(response.body).toEqual({
      policies: [
        { type: 'terms', version: 1, title: 'Terms' },
        { type: 'privacy', version: 2, title: 'Privacy' },
        { type: 'refund', version: 1, title: 'Refund' },
        { type: 'health_disclaimer', version: 3, title: 'Health' },
      ],
      parentalConsent: { version: 4, title: 'Consent' },
      genders: ['female', 'male', 'other'],
      minimumAgeWithoutConsent: 18,
    });
  });

  it('FR-001 signs in a registered active phone student and stores only the token hash', async () => {
    const accountId = new ObjectId();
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
    const token = `student-token-${new ObjectId().toHexString()}`;
    fake.register(token, identity());

    const response = await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: token, deviceId: 'device-a-1234' })
      .expect(201);
    expect(response.body.sessionToken).toEqual(expect.any(String));
    expect(response.body.student).toMatchObject({
      id: accountId.toHexString(),
      fullName: 'Student Name',
      status: 'active',
    });
    const stored = await database.collection('student_sessions').findOne({ _id: accountId });
    expect(stored?.tokenHash).not.toBe(response.body.sessionToken);
    expect(stored?.tokenHash).toMatch(/^[a-f0-9]{64}$/);
  });

  it('FR-001 rolls back token consumption for an unregistered sign-in before registration', async () => {
    const token = `unregistered-${new ObjectId().toHexString()}`;
    fake.register(
      token,
      identity({ uid: `new-${new ObjectId().toHexString()}`, phoneNumber: '+919876543211' }),
    );
    await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: token, deviceId: 'device-b-1234' })
      .expect(404)
      .expect((response) => expect(response.body.error.code).toBe('STUDENT_NOT_REGISTERED'));

    await request(app.getHttpServer())
      .post('/v1/auth/student/registrations')
      .send({
        idToken: token,
        deviceId: 'device-b-1234',
        fullName: 'New Student',
        email: 'new.student@example.test',
        dateOfBirth: '2000-01-01',
        gender: 'female',
        acceptedPolicies: [
          { type: 'terms', version: 1 },
          { type: 'privacy', version: 2 },
          { type: 'refund', version: 1 },
          { type: 'health_disclaimer', version: 3 },
        ],
      })
      .expect(201);
  });

  it.each([
    ['future date of birth', { dateOfBirth: '2027-01-01' }],
    ['1899 date of birth', { dateOfBirth: '1899-12-31' }],
    ['invalid calendar date', { dateOfBirth: '2026-02-31' }],
    ['bad gender', { gender: 'unknown' }],
    ['bad device id', { deviceId: 'bad' }],
  ])('FR-002 rejects %s without echoing input', async (_label, override) => {
    const token = `validation-${new ObjectId().toHexString()}`;
    fake.register(
      token,
      identity({ uid: `validation-${new ObjectId().toHexString()}`, phoneNumber: '+919876543212' }),
    );
    const response = await request(app.getHttpServer())
      .post('/v1/auth/student/registrations')
      .send({
        idToken: token,
        deviceId: 'device-valid-1234',
        fullName: 'Validation Student',
        email: 'validation@example.test',
        dateOfBirth: '2000-01-01',
        gender: 'female',
        acceptedPolicies: [],
        ...override,
      })
      .expect(400);
    expect(JSON.stringify(response.body)).not.toContain('validation@example.test');
    expect(JSON.stringify(response.body)).not.toContain(token);
  });

  it('FR-006 requires consent for a minor', async () => {
    const token = `minor-${new ObjectId().toHexString()}`;
    fake.register(
      token,
      identity({ uid: `minor-${new ObjectId().toHexString()}`, phoneNumber: '+919876543213' }),
    );
    await request(app.getHttpServer())
      .post('/v1/auth/student/registrations')
      .send({
        idToken: token,
        deviceId: 'device-minor-123',
        fullName: 'Minor Student',
        email: 'minor@example.test',
        dateOfBirth: '2009-12-17',
        gender: 'other',
        acceptedPolicies: [
          { type: 'terms', version: 1 },
          { type: 'privacy', version: 2 },
          { type: 'refund', version: 1 },
          { type: 'health_disclaimer', version: 3 },
        ],
      })
      .expect(400)
      .expect((response) => expect(response.body.error.code).toBe('PARENTAL_CONSENT_REQUIRED'));
  });

  it('FR-003 replaces the old device session and increments generation', async () => {
    const switchUid = `switch-${new ObjectId().toHexString()}`;
    const switchPhone = '+919876543215';
    const switchAccountId = new ObjectId();
    await database.collection('student_accounts').insertOne({
      _id: switchAccountId,
      firebaseUid: switchUid,
      phoneNumber: switchPhone,
      fullName: 'Switch Student',
      email: `${switchUid}@example.test`,
      dateOfBirth: '2000-01-01',
      gender: 'other',
      status: 'active',
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    const token = `switch-${new ObjectId().toHexString()}`;
    fake.register(token, identity({ uid: switchUid, phoneNumber: switchPhone }));
    await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: token, deviceId: 'device-c-1234' })
      .expect(201);
    const second = `switch-2-${new ObjectId().toHexString()}`;
    fake.register(second, identity({ uid: switchUid, phoneNumber: switchPhone }));
    const response = await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: second, deviceId: 'device-d-1234' })
      .expect(201);
    expect(response.body.sessionGeneration).toBe(2);
    expect(await database.collection('student_sessions').countDocuments({ _id: switchAccountId })).toBe(1);
  });

  it('FR-003 and FR-004 rate-limit both public POST routes after ten requests', async () => {
    const token = `rate-${new ObjectId().toHexString()}`;
    fake.register(
      token,
      identity({ uid: `rate-${new ObjectId().toHexString()}`, phoneNumber: '+919876543214' }),
    );
    const sessionResponses = await Promise.all(
      Array.from({ length: 11 }, () =>
        request(app.getHttpServer())
          .post('/v1/auth/student/sessions')
          .send({ idToken: token, deviceId: 'device-rate-123' }),
      ),
    );
    expect(sessionResponses.at(-1)?.status).toBe(429);
    const registrationResponses = await Promise.all(
      Array.from({ length: 11 }, () =>
        request(app.getHttpServer()).post('/v1/auth/student/registrations').send({
          idToken: token,
          deviceId: 'device-rate-123',
          fullName: 'Rate Student',
          email: 'rate@example.test',
          dateOfBirth: '2000-01-01',
          gender: 'female',
          acceptedPolicies: [],
        }),
      ),
    );
    expect(registrationResponses.at(-1)?.status).toBe(429);
  });
});
