import { ObjectId } from 'mongodb';
import type { Response } from 'express';
import { FixedClock } from '../../core/clock/clock';
import { StaffService } from './staff.service';

describe('StaffService (FR-110, FR-111)', () => {
  const clock = new FixedClock('2026-12-12T00:00:00Z');
  const staff = {
    _id: new ObjectId(),
    firebaseUid: 'uid',
    phoneNumber: '+911234567890',
    displayName: 'Owner',
    status: 'active' as const,
    isSuperAdmin: true,
    isOwner: true,
    roleIds: [],
    createdAt: clock.now(),
    updatedAt: clock.now(),
  };
  function make() {
    const repository = {
      findByFirebaseUid: jest.fn().mockResolvedValue(staff),
      insertSession: jest.fn(),
      updateLastSignIn: jest.fn(),
      findById: jest.fn().mockResolvedValue(staff),
      findSession: jest
        .fn()
        .mockResolvedValue({ idleExpiresAt: clock.now(), absoluteExpiresAt: clock.now() }),
      updateSession: jest.fn(),
    };
    const identity = {
      verifyForExchange: jest
        .fn()
        .mockResolvedValue({ uid: 'uid', signInProvider: 'password', emailVerified: true }),
    };
    const transaction = { run: jest.fn((fn: (session: object) => Promise<unknown>) => fn({})) };
    const audit = { record: jest.fn() };
    return {
      service: new StaffService(
        repository as never,
        identity as never,
        transaction as never,
        clock,
        {
          STAFF_CSRF_SECRET: 'a'.repeat(32),
        } as never,
        audit as never,
      ),
      repository,
      identity,
      audit,
    };
  }
  it('supports password sign-in, /me and sign-out', async () => {
    const { service, repository, audit } = make();
    const cookie = jest.fn();
    const response = { cookie } as unknown as Response;
    const result = await service.signIn('token', response);
    expect(result.staff.isOwner).toBe(true);
    expect(
      await service.me({
        staffId: staff._id.toHexString(),
        sessionId: 's',
        isOwner: true,
        isSuperAdmin: true,
      }),
    ).toHaveProperty('csrfToken');
    await service.signOut(
      { staffId: staff._id.toHexString(), sessionId: 's', isOwner: true, isSuperAdmin: true },
      response,
    );
    expect(repository.updateSession).toHaveBeenCalled();
    expect(audit.record).toHaveBeenCalledTimes(2);
    expect(audit.record.mock.calls.map((call) => (call[0] as { action: string }).action)).toEqual([
      'staff.sign_in',
      'staff.sign_out',
    ]);
  });
  it.each([
    ['custom', true, 'STAFF_SIGN_IN_METHOD_NOT_ALLOWED'],
    ['password', false, 'STAFF_EMAIL_NOT_VERIFIED'],
  ])('rejects disallowed staff sign-in (%s)', async (provider, verified, code) => {
    const { service, identity } = make();
    identity.verifyForExchange.mockResolvedValue({
      uid: 'uid',
      signInProvider: provider,
      emailVerified: verified,
    });
    await expect(service.signIn('token', { cookie: jest.fn() } as unknown as Response)).rejects.toMatchObject(
      { code },
    );
  });

  it('does not set a cookie when the transaction fails after inserting the session (FR-110)', async () => {
    const { service, repository } = make();
    const cookie = jest.fn();
    const response = { cookie } as never;
    repository.updateLastSignIn.mockRejectedValue(new Error('write failed'));
    await expect(service.signIn('token', response)).rejects.toThrow('write failed');
    expect(cookie).not.toHaveBeenCalled();
  });

  it('rejects inactive or missing staff and accepts phone sign-in (FR-110)', async () => {
    const { service, identity, repository } = make();
    identity.verifyForExchange.mockResolvedValueOnce({
      uid: 'uid',
      signInProvider: 'phone',
      emailVerified: false,
    });
    await expect(
      service.signIn('token', { cookie: jest.fn() } as unknown as Response),
    ).resolves.toBeDefined();
    repository.findByFirebaseUid.mockResolvedValueOnce(undefined);
    await expect(service.signIn('token', { cookie: jest.fn() } as unknown as Response)).rejects.toMatchObject(
      {
        code: 'STAFF_ACCESS_DENIED',
      },
    );
    repository.findById.mockResolvedValueOnce(undefined);
    await expect(
      service.me({ staffId: staff._id.toHexString(), sessionId: 's', isOwner: false, isSuperAdmin: false }),
    ).rejects.toMatchObject({ code: 'STAFF_SESSION_INVALID' });
  });
});
