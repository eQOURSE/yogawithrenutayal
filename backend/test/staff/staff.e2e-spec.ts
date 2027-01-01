import { INestApplication } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import type { Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';

describe('Staff sessions (FR-110, FR-111, FR-114)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let fake: FakeIdentityVerifier;
  const now = new FixedClock('2026-12-12T00:00:00.000Z');
  const uid = `staff-${new ObjectId().toHexString()}`;
  const token = `staff-token-${new ObjectId().toHexString()}`;

  beforeAll(async () => {
    ({ app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('staff') },
      override: (builder) => {
        fake = new FakeIdentityVerifier();
        return builder
          .overrideProvider(IdentityVerifier)
          .useValue(fake)
          .overrideProvider(Clock)
          .useValue(now);
      },
    }));
    const db = app.get<Db>(MONGO_DB);
    await db.collection('staff_accounts').insertOne({
      _id: new ObjectId(),
      firebaseUid: uid,
      phoneNumber: '+919876543210',
      displayName: 'Owner',
      status: 'active',
      isSuperAdmin: true,
      isOwner: true,
      roleIds: [],
      createdAt: now.now(),
      updatedAt: now.now(),
    });
    fake.register(token, {
      uid,
      signInProvider: 'phone',
      phoneNumber: '+919876543210',
      emailVerified: false,
      authTime: now.now(),
      issuedAt: now.now(),
      expiresAt: new Date(now.now().getTime() + 3600_000),
    });
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  it('exchanges an OTP token for a secure session and reads /me (FR-110)', async () => {
    const agent = request.agent(app.getHttpServer());
    const signIn = await agent.post('/v1/admin/auth/sessions').send({ idToken: token }).expect(201);
    expect(signIn.headers['set-cookie']?.[0]).toMatch(/__Host-staff_sid=/);
    expect(signIn.headers['set-cookie']?.[0]).toMatch(/HttpOnly/);
    expect(signIn.headers['set-cookie']?.[0]).toMatch(/Secure/);
    expect(signIn.headers['set-cookie']?.[0]).toMatch(/SameSite=Strict/);
    expect(signIn.body.csrfToken).toEqual(expect.any(String));
    const cookie = signIn.headers['set-cookie']?.[0]?.split(';')[0];
    const me = await request(app.getHttpServer())
      .get('/v1/admin/me')
      .set('Cookie', cookie ?? '')
      .expect(200);
    expect(me.body.staff.displayName).toBe('Owner');
  });
});
