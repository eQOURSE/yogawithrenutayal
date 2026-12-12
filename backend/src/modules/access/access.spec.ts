import { ObjectId } from 'mongodb';
import { PERMISSION_CATALOGUE, PERMISSION_KEYS } from './permissions';
import { AccessService, roleNameKey } from './access.service';
import type { RolesRepository } from './roles.repository';

describe('Task 10 access catalogue and effective permissions (FR-109, FR-116)', () => {
  it('lists exactly the approved permission keys (FR-109)', () => {
    expect(PERMISSION_KEYS).toEqual([
      'staff.manage',
      'roles.manage',
      'audit.read',
      'content.manage',
      'students.read',
      'students.suspend',
      'students.subscriptions.adjust',
      'media.manage',
      'premieres.schedule',
      'free-videos.manage',
      'refunds.decide',
      'payments.read',
      'notifications.send',
      'system.manage',
      'chat.instructor',
      'chat.support',
      'reports.read',
      'reports.export',
    ]);
    expect(Object.keys(PERMISSION_CATALOGUE)).toEqual(PERMISSION_KEYS);
  });

  it('grants every permission to Super Admin and active roles only to other staff (FR-109)', async () => {
    const roles = {
      findByIds: jest.fn().mockResolvedValue([{ status: 'active', permissions: ['roles.manage'] }]),
    };
    const service = new AccessService(roles as unknown as RolesRepository, { now: jest.fn() });
    expect(await service.effectivePermissions({ isSuperAdmin: true, roleIds: [] })).toEqual(
      [...PERMISSION_KEYS].sort(),
    );
    expect(await service.effectivePermissions({ isSuperAdmin: false, roleIds: [new ObjectId()] })).toEqual([
      'roles.manage',
    ]);
  });

  it('ignores archived roles and unknown permission strings (FR-109)', async () => {
    const roles = {
      findByIds: jest.fn().mockResolvedValue([
        { status: 'archived', permissions: ['roles.manage'] },
        { status: 'active', permissions: ['not-a-permission', 'staff.manage'] },
      ]),
    };
    const service = new AccessService(roles as unknown as RolesRepository, { now: jest.fn() });
    await expect(service.effectivePermissions({ isSuperAdmin: false, roleIds: [] })).resolves.toEqual([
      'staff.manage',
    ]);
  });

  it('rejects empty, duplicate and unknown permissions and invalid ids (FR-109)', () => {
    const service = new AccessService({ findByIds: jest.fn() } as unknown as RolesRepository, {
      now: jest.fn(),
    });
    expect(() => service.validatePermissions([])).toThrow('Request validation failed');
    expect(() => service.validatePermissions(['roles.manage', 'roles.manage'])).toThrow(
      'Request validation failed',
    );
    expect(() => service.validatePermissions(['not-a-permission'])).toThrow('Request validation failed');
    expect(() => service.parseRoleId('bad')).toThrow('Role not found');
    expect(service.parseRoleId('0123456789abcdef01234567')).toBeInstanceOf(ObjectId);
    expect(service.catalogue()).toHaveLength(18);
    expect(roleNameKey('  Support  ')).toBe('support');
  });
});
