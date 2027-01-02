import { Controller } from '@nestjs/common';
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

@Controller()
class StudentAdminTestController {}

describe('Student admin management (FR-112, FR-113, FR-115)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let database: Db;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-17T00:00:00.000Z');
  const adminUid = `admin-${new ObjectId().toHexString()}`;
  const adminId = new ObjectId();
  const limitedUid = `limited-${new ObjectId().toHexString()}`;
  const limitedId = new ObjectId();
  const suspendRoleId = new ObjectId();

  function identity(uid: string, overrides: Partial<VerifiedIdentity> = {}): VerifiedIdentity {
    return {
      uid,
      signInProvider: 'phone',
      phoneNumber: '+919876543210',
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 3600000),
      ...overrides,
    };
  }

  async function adminSession() {
    const token = `admin-sign-in-${new ObjectId().toHexString()}`;
    fake.register(token, identity(adminUid));
    const response = await request(app.getHttpServer())
      .post('/v1/admin/auth/sessions')
      .send({ idToken: token })
      .expect(201);
    return {
      cookie: response.headers['set-cookie']?.[0] ?? '',
      csrf: response.body.csrfToken as string,
      reauth: () => {
        const reauth = `admin-reauth-${new ObjectId().toHexString()}`;
        fake.register(reauth, identity(adminUid));
        return reauth;
      },
    };
  }

  async function limitedSession() {
    const token = `limited-sign-in-${new ObjectId().toHexString()}`;
    fake.register(token, identity(limitedUid));
    const response = await request(app.getHttpServer())
      .post('/v1/admin/auth/sessions')
      .send({ idToken: token })
      .expect(201);
    return {
      cookie: response.headers['set-cookie']?.[0] ?? '',
      csrf: response.body.csrfToken as string,
      reauth: () => {
        const reauth = `limited-reauth-${new ObjectId().toHexString()}`;
        fake.register(reauth, identity(limitedUid));
        return reauth;
      },
    };
  }

  async function student(status: 'active' | 'suspended' | 'blocked' | 'pending_deletion' = 'active') {
    const id = new ObjectId();
    const uid = `student-${id.toHexString()}`;
    const phoneNumber = `+91${id.toHexString().slice(-12)}`;
    await database.collection('student_accounts').insertOne({
      _id: id,
      firebaseUid: uid,
      phoneNumber,
      fullName: `Student ${id.toHexString().slice(0, 6)}`,
      email: `${id.toHexString()}@example.test`,
      dateOfBirth: '2000-01-01',
      gender: 'other',
      status,
      createdAt: clock.now(),
      updatedAt: clock.now(),
      lastSignInAt: clock.now(),
    });
    const rawToken = `student-session-${id.toHexString()}`;
    await database.collection('student_sessions').insertOne({
      _id: id,
      tokenHash: createHash('sha256').update(rawToken).digest('hex'),
      generation: 1,
      deviceId: 'device-1234',
      createdAt: clock.now(),
      lastSeenAt: clock.now(),
    });
    fake.register(`firebase-${uid}`, identity(uid, { phoneNumber }));
    return { id, uid, phoneNumber, rawToken, firebaseToken: `firebase-${uid}` };
  }

  beforeAll(async () => {
    fake = new FakeIdentityVerifier();
    ({ app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('student-admin') },
      controllers: [StudentAdminTestController],
      override: (builder) =>
        builder.overrideProvider(IdentityVerifier).useValue(fake).overrideProvider(Clock).useValue(clock),
    }));
    database = app.get<Db>(MONGO_DB);
    await database.collection('staff_accounts').insertOne({
      _id: adminId,
      firebaseUid: adminUid,
      phoneNumber: '+919876543210',
      email: 'admin@example.test',
      displayName: 'Admin',
      status: 'active',
      isSuperAdmin: true,
      isOwner: true,
      roleIds: [],
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    await database.collection('roles').insertOne({
      _id: suspendRoleId,
      name: 'Student suspension staff',
      nameKey: 'student suspension staff',
      description: 'Can suspend students but cannot unblock them',
      permissions: ['students.suspend'],
      status: 'active',
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    await database.collection('staff_accounts').insertOne({
      _id: limitedId,
      firebaseUid: limitedUid,
      phoneNumber: '+919876543211',
      email: 'limited@example.test',
      displayName: 'Limited Admin',
      status: 'active',
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [suspendRoleId],
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('FR-112 requires staff authentication and exposes a PII-safe student list', async () => {
    await request(app.getHttpServer()).get('/v1/admin/students').expect(401);
    const admin = await adminSession();
    const first = await student();
    const response = await request(app.getHttpServer())
      .get('/v1/admin/students')
      .set('Cookie', admin.cookie)
      .query({ q: 'student', limit: 1 })
      .expect(200);
    expect(response.body.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          id: first.id.toHexString(),
          phoneNumber: first.phoneNumber,
          status: 'active',
        }),
      ]),
    );
    expect(JSON.stringify(response.body)).not.toContain('@example.test');
    expect(JSON.stringify(response.body)).not.toContain('dateOfBirth');
  });

  it('FR-112, FR-115 allows only the Super Admin to unblock a blocked student and audits it', async () => {
    const target = await student('blocked');
    const admin = await adminSession();
    const unblocked = await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/unblock`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Mistaken block reviewed' })
      .expect(200);
    expect(unblocked.body.status).toBe('active');
    await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: target.firebaseToken, deviceId: 'device-5678' })
      .expect(201);
    const event = await database.collection('audit_events').findOne({
      action: 'student.unblock',
      'target.id': target.id.toHexString(),
    });
    expect(event).toMatchObject({
      metadata: { fromStatus: 'blocked', toStatus: 'active', sessionRevoked: false },
    });
  });

  it('FR-112 rejects non-Super Admins, missing protections, invalid states, and invalid reasons', async () => {
    const target = await student('blocked');
    const limited = await limitedSession();
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/unblock`)
      .set('Cookie', limited.cookie)
      .set('X-CSRF-Token', limited.csrf)
      .set('X-Reauth-Token', limited.reauth())
      .send({ reason: 'Not allowed for staff' })
      .expect(403)
      .expect((response) => expect(response.body.error.code).toBe('PERMISSION_DENIED'));
    const admin = await adminSession();
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/unblock`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Missing fresh auth' })
      .expect(401)
      .expect((response) => expect(response.body.error.code).toBe('REAUTH_REQUIRED'));
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/unblock`)
      .set('Cookie', admin.cookie)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Missing csrf' })
      .expect(403);
    for (const status of ['active', 'suspended'] as const) {
      const other = await student(status);
      await request(app.getHttpServer())
        .post(`/v1/admin/students/${other.id.toHexString()}/unblock`)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .set('X-Reauth-Token', admin.reauth())
        .send({ reason: 'Invalid state transition' })
        .expect(409)
        .expect((response) => expect(response.body.error.code).toBe('INVALID_STATE'));
    }
    for (const reason of [undefined, '1234', 'x'.repeat(501)]) {
      await request(app.getHttpServer())
        .post(`/v1/admin/students/${target.id.toHexString()}/unblock`)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .set('X-Reauth-Token', admin.reauth())
        .send(reason === undefined ? {} : { reason })
        .expect(400);
    }
    expect(
      await database.collection('audit_events').countDocuments({
        action: 'student.unblock',
        'target.id': target.id.toHexString(),
      }),
    ).toBe(0);
  });

  it('FR-112 suspends, revokes the session, audits, and blocks sign-in until lifted', async () => {
    const target = await student();
    const admin = await adminSession();
    const subscriptionNote = 'Subscription remains unchanged by this suspension';
    const suspended = await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Repeated policy violations', subscriptionNote })
      .expect(200);
    expect(suspended.body).toMatchObject({ status: 'suspended', subscriptionNote });
    expect(await database.collection('student_sessions').findOne({ _id: target.id })).toBeNull();
    const event = await database.collection('audit_events').findOne({
      action: 'student.suspend',
      'target.id': target.id.toHexString(),
    });
    expect(event).toMatchObject({
      reason: `Repeated policy violations | subscription: ${subscriptionNote}`,
      metadata: { fromStatus: 'active', toStatus: 'suspended', sessionRevoked: true },
    });
    expect(JSON.stringify(event)).not.toContain(target.phoneNumber);
    await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: `firebase-${target.uid}`, deviceId: 'device-5678' })
      .expect(403)
      .expect((response) => expect(response.body.error.code).toBe('STUDENT_ACCESS_DENIED'));
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/lift-suspension`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Suspension review completed' })
      .expect(200);
    await request(app.getHttpServer())
      .post('/v1/auth/student/sessions')
      .send({ idToken: `firebase-${target.uid}`, deviceId: 'device-5678' })
      .expect(201);
  });

  it('FR-112 blocks active and suspended students and rejects invalid unblock state', async () => {
    const active = await student();
    const suspended = await student('suspended');
    const admin = await adminSession();
    for (const target of [active, suspended]) {
      await request(app.getHttpServer())
        .post(`/v1/admin/students/${target.id.toHexString()}/block`)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .set('X-Reauth-Token', admin.reauth())
        .send({ reason: 'Permanent block required' })
        .expect(200)
        .expect((response) => expect(response.body.status).toBe('blocked'));
    }
    const activeUnblock = await student();
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${activeUnblock.id.toHexString()}/unblock`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Invalid state transition' })
      .expect(409);
  });

  it('FR-112 rejects invalid transitions and reasons without changing state or auditing', async () => {
    const pending = await student('pending_deletion');
    const suspended = await student('suspended');
    const admin = await adminSession();
    const before = await database.collection('student_accounts').findOne({ _id: pending.id });
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${pending.id.toHexString()}/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Cannot suspend deletion flow' })
      .expect(409)
      .expect((response) => expect(response.body.error.code).toBe('INVALID_STATE'));
    expect(await database.collection('student_accounts').findOne({ _id: pending.id })).toMatchObject(before!);
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${suspended.id.toHexString()}/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Repeated suspension' })
      .expect(409);
    for (const reason of [undefined, '1234', 'x'.repeat(501), '\u0000'.repeat(6)]) {
      await request(app.getHttpServer())
        .post(`/v1/admin/students/${pending.id.toHexString()}/block`)
        .set('Cookie', admin.cookie)
        .set('X-CSRF-Token', admin.csrf)
        .set('X-Reauth-Token', admin.reauth())
        .send(reason === undefined ? {} : { reason })
        .expect(400);
    }
    await request(app.getHttpServer())
      .post(`/v1/admin/students/not-an-object-id/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Invalid target' })
      .expect(404);
  });

  it('FR-112 requires permission, CSRF and fresh reauthentication', async () => {
    const target = await student();
    const admin = await adminSession();
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-Reauth-Token', admin.reauth())
      .send({ reason: 'Missing CSRF' })
      .expect(403);
    await request(app.getHttpServer())
      .post(`/v1/admin/students/${target.id.toHexString()}/suspend`)
      .set('Cookie', admin.cookie)
      .set('X-CSRF-Token', admin.csrf)
      .send({ reason: 'Missing reauthentication' })
      .expect(401);
  });
});
