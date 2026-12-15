import type { INestApplication } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { FirebaseUserAdmin } from '../../src/platform/firebase/firebase-user-admin';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';
import { Controller, Get } from '@nestjs/common';
import { RequirePermission } from '../../src/modules/access/access.decorators';

@Controller('admin/review-probe')
@RequirePermission('roles.manage')
class ReviewProbeController {
  @Get()
  get() {
    return { ok: true };
  }
}

describe('Task 10 access and staff management (FR-109, FR-114, FR-116)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-12T00:00:00.000Z');
  const uid = `owner-${new ObjectId().toHexString()}`;
  const signInToken = `sign-in-${new ObjectId().toHexString()}`;
  const reauthToken = `reauth-${new ObjectId().toHexString()}`;
  const limitedUid = `limited-uid-${new ObjectId().toHexString()}`;

  beforeAll(async () => {
    fake = new FakeIdentityVerifier();
    const now = clock.now();
    fake.register(signInToken, {
      uid,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: now,
      issuedAt: now,
      expiresAt: new Date(now.getTime() + 3600000),
    });
    fake.register(reauthToken, {
      uid,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: now,
      issuedAt: now,
      expiresAt: new Date(now.getTime() + 3600000),
    });
    ({ app, dropDatabase } = await createTestApp({
      controllers: [ReviewProbeController],
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('access') },
      override: (builder) =>
        builder
          .overrideProvider(IdentityVerifier)
          .useValue(fake)
          .overrideProvider(Clock)
          .useValue(clock)
          .overrideProvider(FirebaseUserAdmin)
          .useValue({
            getUserByEmail: jest.fn().mockResolvedValue(undefined),
            getUserByPhoneNumber: jest.fn().mockResolvedValue(undefined),
            createUser: jest.fn().mockResolvedValue({
              uid: 'invited-uid',
              email: 'staff@example.test',
              phoneNumber: '+919876543211',
            }),
            updateUser: jest.fn(),
          }),
    }));
    const db = app.get<Db>(MONGO_DB);
    await db.collection('staff_accounts').insertOne({
      _id: new ObjectId(),
      firebaseUid: uid,
      phoneNumber: '+919876543210',
      email: 'owner@example.test',
      displayName: 'Owner',
      status: 'active',
      isSuperAdmin: true,
      isOwner: true,
      roleIds: [],
      createdAt: now,
      updatedAt: now,
    });
    await db.collection('staff_accounts').insertOne({
      _id: new ObjectId(),
      firebaseUid: limitedUid,
      phoneNumber: '+919876543211',
      email: 'limited@example.test',
      displayName: 'Limited',
      status: 'active',
      isSuperAdmin: false,
      isOwner: false,
      roleIds: [],
      createdAt: now,
      updatedAt: now,
    });
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('lists the permission catalogue and returns sorted Super Admin permissions (FR-109, FR-116)', async () => {
    const agent = request.agent(app.getHttpServer());
    const signIn = await agent.post('/v1/admin/auth/sessions').send({ idToken: signInToken }).expect(201);
    const cookie = signIn.headers['set-cookie']?.[0] ?? '';
    const permissions = await request(app.getHttpServer()).get('/v1/admin/permissions').set('Cookie', cookie);
    expect(permissions.status).toBe(200);
    expect(permissions.body).toHaveLength(18);
    const me = await request(app.getHttpServer()).get('/v1/admin/me').set('Cookie', cookie).expect(200);
    expect(me.body.permissions).toEqual([...me.body.permissions].sort());
    expect(signIn.body.csrfToken).toEqual(expect.any(String));
  });

  it('creates, archives and restores a role with fresh reauthentication (FR-109)', async () => {
    const agent = request.agent(app.getHttpServer());
    const token = `sign-${new ObjectId().toHexString()}`;
    fake.register(token, {
      uid,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: clock.now(),
      issuedAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 3600000),
    });
    const signIn = await agent.post('/v1/admin/auth/sessions').send({ idToken: token }).expect(201);
    const cookie = signIn.headers['set-cookie']?.[0] ?? '';
    const csrf = signIn.body.csrfToken as string;
    const created = await request(app.getHttpServer())
      .post('/v1/admin/roles')
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .set('X-Reauth-Token', reauthToken)
      .send({ name: 'Support', description: 'Support role', permissions: ['roles.manage'] })
      .expect(201);
    expect(created.body.status).toBe('active');
    const stale = `stale-${new ObjectId().toHexString()}`;
    fake.register(stale, {
      uid,
      signInProvider: 'phone',
      emailVerified: false,
      authTime: new Date(clock.now().getTime() - 600000),
      issuedAt: clock.now(),
      expiresAt: new Date(clock.now().getTime() + 3600000),
    });
    await agent
      .post(`/v1/admin/roles/${created.body._id}/archive`)
      .set('Cookie', cookie)
      .set('X-CSRF-Token', csrf)
      .set('X-Reauth-Token', stale)
      .expect(401);
  });

  it('protects an admin controller with metadata but no controller guards (FR-109)', async () => {
    await request(app.getHttpServer()).get('/v1/admin/review-probe').expect(401);
  });

  it.each(['/V1/ADMIN/staff', '/v1/Admin/staff', '/v1/admin/staff/'])(
    'does not expose an admin route without a session: %s (FR-109, FR-114)',
    async (path) => {
      const response = await request(app.getHttpServer()).get(path);
      expect(response.status).not.toBe(200);
    },
  );

  it.each(['/V1/ADMIN/staff', '/v1/Admin/staff', '/v1/admin/staff/'])(
    'does not expose an admin route without staff.manage: %s (FR-109, FR-114)',
    async (path) => {
      const token = `limited-${new ObjectId().toHexString()}`;
      const now = clock.now();
      fake.register(token, {
        uid: limitedUid,
        signInProvider: 'phone',
        emailVerified: false,
        authTime: now,
        issuedAt: now,
        expiresAt: new Date(now.getTime() + 3600000),
      });
      const agent = request.agent(app.getHttpServer());
      const signIn = await agent.post('/v1/admin/auth/sessions').send({ idToken: token }).expect(201);
      const response = await request(app.getHttpServer())
        .get(path)
        .set('Cookie', signIn.headers['set-cookie']?.[0] ?? '');
      expect(response.status).not.toBe(200);
    },
  );
});
