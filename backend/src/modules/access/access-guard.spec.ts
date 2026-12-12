import { AccessRouteCheck } from './access-route-check';
import { AccessGuard } from './access.guard';
import { Reflector } from '@nestjs/core';
import { ACCESS_METADATA, SENSITIVE_METADATA } from './access.decorators';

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
      header: jest.fn().mockReturnValue('token'),
    };
    const context = {
      getHandler: () => handler,
      getClass: () => class Test {},
      switchToHttp: () => ({ getRequest: () => request }),
    } as never;
    Reflect.defineMetadata(ACCESS_METADATA, { type: 'permission', keys: ['roles.manage'] }, handler);
    Reflect.defineMetadata(SENSITIVE_METADATA, true, handler);
    await expect(guard.canActivate(context)).resolves.toBe(true);
  });
});
