import { HttpStatus } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PATH_METADATA } from '@nestjs/common/constants';
import { FixedClock } from '../../core/clock/clock';
import { StaffAuthGuard } from './staff.guard';
import { createCsrfToken, createStaffSessionToken, hashStaffSessionToken } from './staff.crypto';
import { STAFF_SESSION_COOKIE } from './staff.types';

describe('StaffAuthGuard (FR-110, FR-111)', () => {
  const now = new FixedClock('2026-12-12T00:00:00Z');
  const old = new FixedClock('2026-12-11T23:50:00Z').now();
  const idle = new FixedClock('2026-12-13T00:00:00Z').now();
  const absolute = new FixedClock('2027-01-11T00:00:00Z').now();
  const raw = createStaffSessionToken();
  const sessionId = hashStaffSessionToken(raw);
  const session = {
    _id: sessionId,
    staffId: { toHexString: () => '507f1f77bcf86cd799439011' },
    createdAt: now.now(),
    lastSeenAt: old,
    idleExpiresAt: idle,
    absoluteExpiresAt: absolute,
  };
  const staff = {
    _id: session.staffId,
    displayName: 'Owner',
    status: 'active',
    isSuperAdmin: true,
    isOwner: true,
  };

  function context(method: string, headers: Record<string, string> = {}, path = '/v1/admin/me') {
    class Controller {}
    Reflect.defineMetadata(PATH_METADATA, 'admin', Controller);
    const request = {
      method,
      path,
      cookies: { [STAFF_SESSION_COOKIE]: raw },
      header: (name: string) => headers[name],
    };
    return {
      getHandler: () => function handler() {},
      getClass: () => Controller,
      switchToHttp: () => ({ getRequest: () => request, getResponse: () => ({ locals: {} }) }),
    } as never;
  }

  it('rejects missing sessions and accepts a slid session with the right CSRF token', async () => {
    const repository = {
      findSession: jest.fn().mockResolvedValue(session),
      findById: jest.fn().mockResolvedValue(staff),
      updateSession: jest.fn(),
    };
    const guard = new StaffAuthGuard(repository as never, now, new Reflector(), {
      STAFF_CSRF_SECRET: 'a'.repeat(32),
      ADMIN_ORIGINS: ['https://admin.test'],
    } as never);
    class MissingSessionController {}
    Reflect.defineMetadata(PATH_METADATA, 'admin', MissingSessionController);
    await expect(
      guard.canActivate({
        getHandler: () => function handler() {},
        getClass: () => MissingSessionController,
        switchToHttp: () => ({
          getRequest: () => ({ method: 'GET', path: '/v1/admin/me', cookies: {} }),
          getResponse: () => ({ locals: {} }),
        }),
      } as never),
    ).rejects.toMatchObject({ status: HttpStatus.UNAUTHORIZED });
    await expect(
      guard.canActivate(context('DELETE', { 'X-CSRF-Token': createCsrfToken('a'.repeat(32), sessionId) })),
    ).resolves.toBe(true);
    expect(repository.updateSession).toHaveBeenCalled();
  });

  it.each([[{ revokedAt: now.now() }], [{ idleExpiresAt: new FixedClock('2026-12-11T23:59:59Z').now() }]])(
    'rejects an expired or revoked session',
    async (change) => {
      const repository = {
        findSession: jest.fn().mockResolvedValue({ ...session, ...change }),
        findById: jest.fn(),
        updateSession: jest.fn(),
      };
      const guard = new StaffAuthGuard(repository as never, now, new Reflector(), {
        STAFF_CSRF_SECRET: 'a'.repeat(32),
        ADMIN_ORIGINS: ['https://admin.test'],
      } as never);
      await expect(guard.canActivate(context('GET'))).rejects.toMatchObject({
        code: 'STAFF_SESSION_INVALID',
      });
    },
  );

  it('rejects disabled staff and invalid CSRF/origin', async () => {
    const repository = {
      findSession: jest.fn().mockResolvedValue(session),
      findById: jest.fn().mockResolvedValue({ ...staff, status: 'disabled' }),
      updateSession: jest.fn(),
    };
    const guard = new StaffAuthGuard(repository as never, now, new Reflector(), {
      STAFF_CSRF_SECRET: 'a'.repeat(32),
      ADMIN_ORIGINS: ['https://admin.test'],
    } as never);
    await expect(guard.canActivate(context('GET'))).rejects.toMatchObject({ code: 'STAFF_SESSION_INVALID' });
    repository.findById.mockResolvedValue(staff);
    await expect(guard.canActivate(context('DELETE', { 'X-CSRF-Token': 'wrong' }))).rejects.toMatchObject({
      code: 'CSRF_INVALID',
    });
    await expect(
      guard.canActivate(
        context('DELETE', {
          'X-CSRF-Token': createCsrfToken('a'.repeat(32), sessionId),
          Origin: 'https://evil.test',
        }),
      ),
    ).rejects.toMatchObject({ code: 'CSRF_INVALID' });
  });

  it('does not exempt a guarded write merely because its path ends with /auth/sessions (FR-110)', async () => {
    const repository = {
      findSession: jest.fn().mockResolvedValue(session),
      findById: jest.fn().mockResolvedValue(staff),
      updateSession: jest.fn(),
    };
    const guard = new StaffAuthGuard(repository as never, now, new Reflector(), {
      STAFF_CSRF_SECRET: 'a'.repeat(32),
      ADMIN_ORIGINS: ['https://admin.test'],
    } as never);
    await expect(
      guard.canActivate(context('DELETE', {}, '/v1/admin/test/auth/sessions')),
    ).rejects.toMatchObject({
      code: 'CSRF_INVALID',
    });
  });
});
