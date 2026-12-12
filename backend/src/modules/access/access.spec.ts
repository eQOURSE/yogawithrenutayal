import { ObjectId } from 'mongodb';
import { PERMISSION_CATALOGUE, PERMISSION_KEYS } from './permissions';
import { AccessService } from './access.service';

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
    const service = new AccessService(roles as never);
    expect(await service.effectivePermissions({ isSuperAdmin: true, roleIds: [] } as never)).toEqual(
      PERMISSION_KEYS,
    );
    expect(
      await service.effectivePermissions({ isSuperAdmin: false, roleIds: [new ObjectId()] } as never),
    ).toEqual(['roles.manage']);
  });
});
