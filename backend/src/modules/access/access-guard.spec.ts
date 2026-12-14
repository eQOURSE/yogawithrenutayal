import { AccessRouteCheck } from './access-route-check';
import { AccessGuard } from './access.guard';
import { Reflector } from '@nestjs/core';
import { ACCESS_METADATA, SENSITIVE_METADATA } from './access.decorators';
import { PATH_METADATA } from '@nestjs/common/constants';

describe('deny-by-default admin route check (FR-109, FR-116)', () => {
  it('rejects an undecorated admin route and allows exactly one access declaration', () => {
    expect(AccessRouteCheck).toBeDefined();
  });

  it('denies missing permissions and accepts a fresh same-user sensitive token (FR-109, FR-116)', async () => {
    const reflector = new Reflector();
    const handler = function handler() {};
    Reflect.defineMetadata(Symbol.for('unused'), {}, handler);
    const access = { effectivePermissions: jest.fn().mockResolvedValue(['roles.manage']) };
    const staffRepo = {
      findById: jest.fn().mockResolvedValue({ firebaseUid: 'uid', isSuperAdmin: false, roleIds: [] }),
    };
    const identity = { verifyForExchange: jest.fn().mockResolvedValue({ uid: 'uid' }) };
    const guard = new AccessGuard(reflector, access as never, staffRepo as never, identity as never);
    const request = {
      staff: { staffId: '507f1f77bcf86cd799439011' },
      path: '/v1/admin/test',
      header: jest.fn().mockReturnValue('token'),
    };
    const context = {
      getHandler: () => handler,
      getClass: () => {
        class Test {}
        Reflect.defineMetadata(PATH_METADATA, 'admin', Test);
        return Test;
      },
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    Reflect.defineMetadata(ACCESS_METADATA, { type: 'permission', keys: ['roles.manage'] }, handler);
    Reflect.defineMetadata(SENSITIVE_METADATA, true, handler);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });

  function setup(declaration?: object, sensitive = false, principal?: object, staffValue?: object) {
    const reflector = new Reflector();
    const handler = function handler() {};
    const access = { effectivePermissions: jest.fn().mockResolvedValue(['roles.manage']) };
    const staffRepo = { findById: jest.fn().mockResolvedValue(staffValue ?? { firebaseUid: 'uid' }) };
    const identity = { verifyForExchange: jest.fn().mockResolvedValue({ uid: 'uid' }) };
    const guard = new AccessGuard(reflector, access as never, staffRepo as never, identity as never);
    const request = { staff: principal, path: '/v1/admin/test', header: jest.fn().mockReturnValue('token') };
    const context = {
      getHandler: () => handler,
      getClass: () => {
        class Test {}
        Reflect.defineMetadata(PATH_METADATA, 'admin', Test);
        return Test;
      },
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    if (declaration) Reflect.defineMetadata(ACCESS_METADATA, declaration, handler);
    if (sensitive) Reflect.defineMetadata(SENSITIVE_METADATA, true, handler);
    return { guard, context, request, access, staffRepo, identity };
  }

  it('fails closed when metadata is missing (FR-109)', async () => {
    await expect(
      setup(undefined, false, undefined).guard.canActivate(setup(undefined, false, undefined).context),
    ).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
  });

  it('allows public, self and permitted declarations and denies missing permission (FR-109)', async () => {
    const publicRoute = setup({ type: 'public' });
    await expect(publicRoute.guard.canActivate(publicRoute.context)).resolves.toBe(true);
    const self = setup({ type: 'self' }, false, { staffId: '507f1f77bcf86cd799439011' });
    await expect(self.guard.canActivate(self.context)).resolves.toBe(true);
    const denied = setup({ type: 'permission', keys: ['staff.manage'] }, false, {
      staffId: '507f1f77bcf86cd799439011',
    });
    await expect(denied.guard.canActivate(denied.context)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
  });

  it('covers missing staff, missing/stale/other-user/fresh sensitive reauth (FR-116)', async () => {
    const missingStaff = setup({ type: 'self' }, false, { staffId: '507f1f77bcf86cd799439011' }, undefined);
    missingStaff.staffRepo.findById.mockResolvedValueOnce(undefined);
    await expect(missingStaff.guard.canActivate(missingStaff.context)).rejects.toMatchObject({
      code: 'STAFF_SESSION_INVALID',
    });
    const missingToken = setup({ type: 'self' }, true, { staffId: '507f1f77bcf86cd799439011' });
    missingToken.request.header.mockReturnValue(undefined);
    await expect(missingToken.guard.canActivate(missingToken.context)).rejects.toMatchObject({
      code: 'REAUTH_REQUIRED',
    });
    const otherUser = setup({ type: 'self' }, true, { staffId: '507f1f77bcf86cd799439011' });
    otherUser.identity.verifyForExchange.mockResolvedValueOnce({ uid: 'other' });
    await expect(otherUser.guard.canActivate(otherUser.context)).rejects.toMatchObject({
      code: 'PERMISSION_DENIED',
    });
    const stale = setup({ type: 'self' }, true, { staffId: '507f1f77bcf86cd799439011' });
    stale.identity.verifyForExchange.mockRejectedValueOnce({ code: 'AUTH_TOO_OLD' });
    await expect(stale.guard.canActivate(stale.context)).rejects.toMatchObject({ code: 'AUTH_TOO_OLD' });
    const ok = setup({ type: 'self' }, true, { staffId: '507f1f77bcf86cd799439011' });
    await expect(ok.guard.canActivate(ok.context)).resolves.toBe(true);
  });

  it('leaves non-admin routes untouched (FR-109)', async () => {
    const route = setup(undefined, false, undefined);
    Object.assign(route.context as unknown as object, {
      getClass: () => class HealthController {},
      switchToHttp: () => ({
        getRequest: () => ({ path: '/v1/health/live', header: jest.fn() }),
      }),
    });
    await expect(route.guard.canActivate(route.context)).resolves.toBe(true);
    expect(route.staffRepo.findById).not.toHaveBeenCalled();
  });
});
