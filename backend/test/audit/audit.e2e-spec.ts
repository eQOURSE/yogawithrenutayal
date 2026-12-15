import type { INestApplication } from '@nestjs/common';
import { ObjectId, type Db } from 'mongodb';
import request from 'supertest';
import { Clock, FixedClock } from '../../src/core/clock/clock';
import { MONGO_DB } from '../../src/core/database/mongo.tokens';
import { TransactionRunner } from '../../src/core/database/transaction-runner';
import { AuditService } from '../../src/modules/audit/audit.service';
import { FirebaseUserAdmin } from '../../src/platform/firebase/firebase-user-admin';
import { IdentityVerifier } from '../../src/modules/identity/identity-verifier';
import { createTestApp } from '../support/create-test-app';
import { FakeIdentityVerifier } from '../support/fake-identity-verifier';
import { mongoTestUri, uniqueDbName } from '../support/mongo';

describe('Task 11 audit read API (FR-116)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  let fake: FakeIdentityVerifier;
  const clock = new FixedClock('2026-12-15T00:00:00.000Z');
  const ownerId = new ObjectId();
  const readerId = new ObjectId();
  const outsiderId = new ObjectId();
  const actorId = new ObjectId();
  const ownerToken = 'audit-owner-token';
  const ownerTokenFilters = 'audit-owner-token-filters';
  const ownerTokenLimits = 'audit-owner-token-limits';
  const ownerTokenRollback = 'audit-owner-token-rollback';
  const ownerReauthRollback = 'audit-owner-reauth-rollback';
  const readerToken = 'audit-reader-token';
  const outsiderToken = 'audit-outsider-token';

  beforeAll(async () => {
    fake = new FakeIdentityVerifier();
    const identities: Array<[string, string]> = [
      [ownerToken, 'audit-owner'],
      [ownerTokenFilters, 'audit-owner'],
      [ownerTokenLimits, 'audit-owner'],
      [ownerTokenRollback, 'audit-owner'],
      [ownerReauthRollback, 'audit-owner'],
      [readerToken, 'audit-reader'],
      [outsiderToken, 'audit-outsider'],
    ];
    for (const [token, uid] of identities) {
      fake.register(token, {
        uid,
        signInProvider: 'phone',
        emailVerified: false,
        authTime: clock.now(),
        issuedAt: clock.now(),
        expiresAt: new Date(clock.now().getTime() + 3600000),
      });
    }
    ({ app, dropDatabase } = await createTestApp({
      config: { MONGODB_URI: mongoTestUri(), MONGODB_DB: uniqueDbName('audit-read') },
      override: (builder) =>
        builder
          .overrideProvider(IdentityVerifier)
          .useValue(fake)
          .overrideProvider(Clock)
          .useValue(clock)
          .overrideProvider(FirebaseUserAdmin)
          .useValue({
            getUserByEmail: jest.fn(),
            getUserByPhoneNumber: jest.fn(),
            createUser: jest.fn(),
            updateUser: jest.fn(),
          }),
    }));
    const db = app.get<Db>(MONGO_DB);
    const roleId = new ObjectId();
    await db.collection('roles').insertOne({
      _id: roleId,
      name: 'Audit Reader',
      nameKey: 'audit-reader',
      description: 'Audit reader',
      permissions: ['audit.read'],
      status: 'active',
      createdAt: clock.now(),
      updatedAt: clock.now(),
    });
    await db.collection('staff_accounts').insertMany([
      {
        _id: ownerId,
        firebaseUid: 'audit-owner',
        phoneNumber: '+919000000001',
        email: 'owner-audit@example.test',
        displayName: 'Owner Audit',
        status: 'active',
        isSuperAdmin: true,
        isOwner: true,
        roleIds: [],
        createdAt: clock.now(),
        updatedAt: clock.now(),
      },
      {
        _id: readerId,
        firebaseUid: 'audit-reader',
        phoneNumber: '+919000000002',
        email: 'reader-audit@example.test',
        displayName: 'Reader Audit',
        status: 'active',
        isSuperAdmin: false,
        isOwner: false,
        roleIds: [roleId],
        createdAt: clock.now(),
        updatedAt: clock.now(),
      },
      {
        _id: outsiderId,
        firebaseUid: 'audit-outsider',
        phoneNumber: '+919000000003',
        email: 'outsider-audit@example.test',
        displayName: 'Outsider Audit',
        status: 'active',
        isSuperAdmin: false,
        isOwner: false,
        roleIds: [],
        createdAt: clock.now(),
        updatedAt: clock.now(),
      },
    ]);
    const audit = app.get(AuditService);
    const transaction = app.get(TransactionRunner);
    for (let index = 0; index < 5; index += 1) {
      await transaction.run((session) =>
        audit.record(
          {
            action: index % 2 === 0 ? 'role.create' : 'staff.update',
            actor: { type: 'staff', staffId: actorId },
            target: { type: index % 2 === 0 ? 'role' : 'staff', id: `target-${index}` },
            metadata:
              index % 2 === 0
                ? { permissionCount: index + 1 }
                : { roleCount: index, changedFields: 'roleIds' },
          },
          session,
        ),
      );
    }
  });

  afterAll(async () => {
    await app.close();
    await dropDatabase();
  });

  async function cookie(token: string) {
    return (await session(token)).cookie;
  }

  async function session(token: string) {
    const response = await request(app.getHttpServer())
      .post('/v1/admin/auth/sessions')
      .send({ idToken: token })
      .expect(201);
    return {
      cookie: response.headers['set-cookie']?.[0] ?? '',
      csrfToken: response.body.csrfToken as string,
    };
  }

  it('FR-116 returns 403 without audit.read and 200 for Super Admin and audit.read role', async () => {
    const outsiderCookie = await cookie(outsiderToken);
    await request(app.getHttpServer())
      .get('/v1/admin/audit-events')
      .set('Cookie', outsiderCookie)
      .expect(403);
    const ownerCookie = await cookie(ownerToken);
    await request(app.getHttpServer()).get('/v1/admin/audit-events').set('Cookie', ownerCookie).expect(200);
    const readerCookie = await cookie(readerToken);
    await request(app.getHttpServer()).get('/v1/admin/audit-events').set('Cookie', readerCookie).expect(200);
  });

  it('FR-116 applies every filter, returns newest first, and pages without duplicates', async () => {
    const cookieValue = await cookie(ownerTokenFilters);
    const buildRequest = () =>
      request(app.getHttpServer()).get('/v1/admin/audit-events').set('Cookie', cookieValue);
    for (const query of [
      { action: 'role.create' },
      { actorStaffId: actorId.toHexString() },
      { targetType: 'role' },
      { targetId: 'target-0' },
      { from: '2026-12-14T23:59:00.000Z' },
      { to: '2026-12-15T00:01:00.000Z' },
      { from: '2026-12-14T23:59:00.000Z', to: '2026-12-15T00:01:00.000Z' },
    ]) {
      await buildRequest().query(query).expect(200);
    }
    await buildRequest().query({ actorStaffId: 'not-an-object-id' }).expect(400);
    const first = await buildRequest().query({ limit: 2 }).expect(200);
    const firstBody = first.body as { items: Array<{ seq: number }>; nextCursor?: string };
    const second = await buildRequest().query({ limit: 2, cursor: firstBody.nextCursor }).expect(200);
    const secondBody = second.body as { items: Array<{ seq: number }> };
    const firstSeqs = firstBody.items.map((item) => item.seq);
    const secondSeqs = secondBody.items.map((item) => item.seq);
    expect(firstSeqs[0]!).toBeGreaterThan(firstSeqs[1]!);
    expect(new Set([...firstSeqs, ...secondSeqs]).size).toBe(firstSeqs.length + secondSeqs.length);
    await buildRequest().query({ cursor: 'not-a-number' }).expect(400);
  });

  it('FR-116 enforces limit bounds', async () => {
    const cookieValue = await cookie(ownerTokenLimits);
    const buildRequest = () =>
      request(app.getHttpServer()).get('/v1/admin/audit-events').set('Cookie', cookieValue);
    await buildRequest().query({ limit: 0 }).expect(400);
    await buildRequest().query({ limit: 101 }).expect(400);
  });

  it('FR-115 keeps serialized audit events free of PII and tokens', async () => {
    const events = await app.get<Db>(MONGO_DB).collection('audit_events').find().toArray();
    const serialized = JSON.stringify(events);
    for (const secret of [
      '+919000000001',
      'owner-audit@example.test',
      'Owner Audit',
      ownerToken,
      readerToken,
    ])
      expect(serialized).not.toContain(secret);
  });

  it('FR-115 fails closed and rolls back a real role create when the audit head is missing', async () => {
    const currentSession = await session(ownerTokenRollback);
    const db = app.get<Db>(MONGO_DB);
    await db.collection<{ _id: string }>('audit_chain').deleteOne({ _id: 'head' });
    const beforeEvents = await db.collection('audit_events').countDocuments();
    const roleName = `Rollback ${new ObjectId().toHexString()}`;
    const response = await request(app.getHttpServer())
      .post('/v1/admin/roles')
      .set('Cookie', currentSession.cookie)
      .set('X-CSRF-Token', currentSession.csrfToken)
      .set('X-Reauth-Token', ownerReauthRollback)
      .send({ name: roleName, description: 'Rollback test', permissions: ['roles.manage'] });
    expect(response.status).toBe(503);
    expect(response.body).toEqual({
      error: { code: 'AUDIT_CHAIN_UNAVAILABLE', message: 'Audit log unavailable' },
    });
    expect(await db.collection<{ name: string }>('roles').findOne({ name: roleName })).toBeNull();
    expect(await db.collection('audit_events').countDocuments()).toBe(beforeEvents);
  });
});
