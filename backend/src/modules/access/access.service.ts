import { HttpStatus, Injectable } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import type { StaffAccount } from '../staff/staff.types';
import { isPermissionKey, PERMISSION_CATALOGUE, PERMISSION_KEYS, type PermissionKey } from './permissions';
import { RolesRepository } from './roles.repository';

@Injectable()
export class AccessService {
  constructor(
    private readonly roles: RolesRepository,
    private readonly clock: Clock,
  ) {}

  async effectivePermissions(
    staff: Pick<StaffAccount, 'isSuperAdmin' | 'roleIds'>,
  ): Promise<PermissionKey[]> {
    if (staff.isSuperAdmin) return [...PERMISSION_KEYS].sort();
    const activeRoles = await this.roles.findByIds(staff.roleIds);
    const permissions = new Set<PermissionKey>();
    for (const role of activeRoles) {
      if (role.status !== 'active') continue;
      for (const permission of role.permissions) if (isPermissionKey(permission)) permissions.add(permission);
    }
    return [...permissions].sort();
  }

  catalogue() {
    return PERMISSION_KEYS.map((key) => ({ key, ...PERMISSION_CATALOGUE[key] }));
  }

  validatePermissions(permissions: string[]): asserts permissions is PermissionKey[] {
    if (
      permissions.length === 0 ||
      new Set(permissions).size !== permissions.length ||
      permissions.some((key) => !isPermissionKey(key))
    )
      throw new AppError('VALIDATION_FAILED', 'Request validation failed', HttpStatus.UNPROCESSABLE_ENTITY);
  }

  parseRoleId(value: string): ObjectId {
    if (!/^[0-9a-fA-F]{24}$/.test(value))
      throw new AppError('NOT_FOUND', 'Role not found', HttpStatus.NOT_FOUND);
    return new ObjectId(value);
  }

  now() {
    return this.clock.now();
  }
}

export function roleNameKey(name: string): string {
  return name.trim().toLowerCase();
}
