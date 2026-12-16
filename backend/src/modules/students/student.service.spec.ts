import { MongoServerError, ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { IstCalendar } from '../../core/clock/ist-calendar';
import { StudentService } from './student.service';

const now = new Date('2026-12-16T12:00:00.000Z');
const policies: Array<{ type: string; version: number; title: string }> = [
  { type: 'terms', version: 2, title: 'terms title' },
  { type: 'privacy', version: 3, title: 'privacy title' },
  { type: 'refund', version: 4, title: 'refund title' },
  { type: 'health_disclaimer', version: 5, title: 'health_disclaimer title' },
  { type: 'parental_consent', version: 6, title: 'parental_consent title' },
];

function identity(overrides: Record<string, unknown> = {}) {
  return {
    uid: 'uid-1',
    signInProvider: 'phone',
    phoneNumber: '+919876543210',
    emailVerified: false,
    authTime: now,
    issuedAt: now,
    expiresAt: new Date(now.getTime() + 3600000),
    ...overrides,
  } as never;
}

function input(overrides: Record<string, unknown> = {}) {
  return {
    idToken: 'token',
    deviceId: 'device-01',
    fullName: 'Student Name',
    email: 'student@example.com',
    dateOfBirth: '2000-01-01',
    gender: 'female',
    acceptedPolicies: policies.slice(0, 4).map(({ type, version }) => ({ type, version })),
    ...overrides,
  };
}

function harness() {
  const account = {
    _id: new ObjectId(),
    firebaseUid: 'uid-1',
    phoneNumber: '+919876543210',
    fullName: 'Student Name',
    email: 'student@example.com',
    dateOfBirth: '2000-01-01',
    gender: 'female' as const,
    status: 'active' as const,
    createdAt: now,
    updatedAt: now,
  };
  const repository = {
    findByFirebaseUid: jest.fn().mockResolvedValue(null),
    findByPhoneNumber: jest.fn().mockResolvedValue(null),
    insertAccount: jest.fn().mockResolvedValue(account),
    insertAcceptances: jest.fn().mockResolvedValue(undefined),
    replaceSession: jest.fn().mockResolvedValue({ generation: 1 }),
    updateLastSignIn: jest.fn().mockResolvedValue({ matchedCount: 1 }),
  };
  const content = {
    findCurrentPolicy: jest.fn((type: string) =>
      Promise.resolve(policies.find((policy) => policy.type === type) ?? null),
    ),
  };
  const identityService = { verifyForExchange: jest.fn().mockResolvedValue(identity()) };
  const transaction = { run: jest.fn((callback: (session: object) => Promise<unknown>) => callback({})) };
  const service = new StudentService(
    repository as never,
    content as never,
    identityService as never,
    transaction as never,
    new FixedClock(now),
    new IstCalendar(),
  );
  return { service, repository, content, identityService, transaction, account };
}

describe('StudentService', () => {
  it('FR-001 registers an adult and returns a session', async () => {
    const h = harness();
    await expect(h.service.register(input())).resolves.toMatchObject({ sessionGeneration: 1 });
    expect(h.repository.insertAcceptances).toHaveBeenCalledTimes(1);
  });

  it('FR-131 returns current requirements and normalizes optional device data', async () => {
    const h = harness();
    await expect(h.service.requirements()).resolves.toMatchObject({
      minimumAgeWithoutConsent: 18,
      genders: ['female', 'male', 'other'],
    });
    await expect(h.service.register(input({ deviceName: '  Pixel  ' }))).resolves.toBeDefined();
  });

  it('FR-003 signs in and rejects an unregistered account', async () => {
    const h = harness();
    h.repository.findByFirebaseUid.mockResolvedValueOnce(h.account);
    await expect(h.service.signIn('token', 'device-01')).resolves.toMatchObject({ sessionGeneration: 1 });
    h.repository.findByFirebaseUid.mockResolvedValueOnce(null);
    await expect(h.service.signIn('token', 'device-01')).rejects.toMatchObject({
      code: 'STUDENT_NOT_REGISTERED',
    });
  });

  it.each(['suspended', 'blocked', 'pending_deletion'] as const)(
    'FR-004 denies %s accounts',
    async (status) => {
      const h = harness();
      h.repository.findByFirebaseUid.mockResolvedValue({ ...h.account, status });
      await expect(h.service.signIn('token', 'device-01')).rejects.toMatchObject({ status: 403 });
    },
  );

  it('FR-001 rejects non-phone identity and duplicate accounts', async () => {
    const h = harness();
    h.identityService.verifyForExchange.mockResolvedValueOnce(identity({ signInProvider: 'password' }));
    await expect(h.service.register(input())).rejects.toMatchObject({
      code: 'STUDENT_SIGN_IN_METHOD_NOT_ALLOWED',
    });
    h.identityService.verifyForExchange.mockResolvedValueOnce(identity());
    h.repository.findByFirebaseUid.mockResolvedValueOnce(h.account);
    await expect(h.service.register(input())).rejects.toMatchObject({ code: 'STUDENT_ALREADY_REGISTERED' });
    h.repository.findByFirebaseUid.mockResolvedValueOnce(null);
    h.repository.findByPhoneNumber.mockResolvedValueOnce(h.account);
    await expect(h.service.register(input())).rejects.toMatchObject({ code: 'STUDENT_ALREADY_REGISTERED' });
    h.repository.findByPhoneNumber.mockResolvedValueOnce(null);
    h.repository.insertAccount.mockRejectedValueOnce(
      new MongoServerError({ message: 'duplicate', code: 11000 }),
    );
    await expect(h.service.register(input())).rejects.toMatchObject({ code: 'STUDENT_ALREADY_REGISTERED' });
  });

  it('FR-003 rejects identities without a phone number and registration without a session', async () => {
    const h = harness();
    h.identityService.verifyForExchange.mockResolvedValueOnce(identity({ phoneNumber: undefined }));
    await expect(h.service.signIn('token', 'device-01')).rejects.toMatchObject({
      code: 'STUDENT_SIGN_IN_METHOD_NOT_ALLOWED',
    });
    h.repository.replaceSession.mockResolvedValueOnce(null);
    await expect(h.service.register(input())).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });

  it('FR-006 enforces minor consent and adult no-consent rules', async () => {
    const h = harness();
    await expect(h.service.register(input({ dateOfBirth: '2010-12-16' }))).rejects.toMatchObject({
      code: 'PARENTAL_CONSENT_REQUIRED',
    });
    await expect(
      h.service.register(
        input({ dateOfBirth: '2010-12-16', parentalConsent: { version: 6, accepted: true } }),
      ),
    ).resolves.toBeDefined();
    await expect(
      h.service.register(
        input({ dateOfBirth: '2010-12-16', parentalConsent: { version: 5, accepted: true } }),
      ),
    ).rejects.toMatchObject({ code: 'POLICY_VERSION_STALE' });
    await expect(
      h.service.register(input({ parentalConsent: { version: 6, accepted: true } })),
    ).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('FR-131 rejects stale or incomplete policy acceptance and unavailable policies', async () => {
    const h = harness();
    await expect(h.service.register(input({ acceptedPolicies: [] }))).rejects.toMatchObject({
      code: 'POLICY_VERSION_STALE',
    });
    h.content.findCurrentPolicy.mockResolvedValue(null);
    await expect(h.service.requirements()).rejects.toMatchObject({ code: 'POLICIES_UNAVAILABLE' });
  });

  it('FR-001 validates registration and device fields', async () => {
    for (const overrides of [
      { fullName: 'x' },
      { email: 'not-an-email' },
      { dateOfBirth: '2000-02-31' },
      { dateOfBirth: '20000101' },
      { dateOfBirth: '1899-12-31' },
      { gender: 'invalid' },
      { deviceId: 'short' },
      { deviceName: 'x'.repeat(81) },
    ]) {
      const h = harness();
      await expect(h.service.register(input(overrides))).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    }
    const h = harness();
    await expect(h.service.signIn('token', 'short')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
  });

  it('FR-003 rolls back when session or account update does not match', async () => {
    const h = harness();
    h.repository.findByFirebaseUid.mockResolvedValue(h.account);
    h.repository.replaceSession.mockResolvedValueOnce(null);
    await expect(h.service.signIn('token', 'device-01')).rejects.toMatchObject({ code: 'INVALID_STATE' });
    h.repository.replaceSession.mockResolvedValueOnce({ generation: 1 });
    h.repository.updateLastSignIn.mockResolvedValueOnce({ matchedCount: 0 });
    await expect(h.service.signIn('token', 'device-01')).rejects.toMatchObject({ code: 'INVALID_STATE' });
  });
});
