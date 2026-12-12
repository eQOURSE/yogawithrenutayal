import { SetMetadata } from '@nestjs/common';
import { ApiSecurity } from '@nestjs/swagger';
import type { PermissionKey } from './permissions';

export const ACCESS_METADATA = Symbol('admin-access');
export const SENSITIVE_METADATA = Symbol('sensitive-staff-action');

export type AccessDeclaration =
  { type: 'permission'; keys: PermissionKey[] } | { type: 'self' } | { type: 'public' };

export const RequirePermission = (...keys: PermissionKey[]) =>
  SetMetadata(ACCESS_METADATA, { type: 'permission', keys });
export const StaffSelf = () => SetMetadata(ACCESS_METADATA, { type: 'self' } satisfies AccessDeclaration);
export const PublicAdminRoute = () =>
  SetMetadata(ACCESS_METADATA, { type: 'public' } satisfies AccessDeclaration);
export const SensitiveStaffAction =
  () => (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    SetMetadata(SENSITIVE_METADATA, true)(
      target,
      key as string,
      descriptor as TypedPropertyDescriptor<unknown>,
    );
    ApiSecurity('reauth-token')(target, key as string, descriptor as TypedPropertyDescriptor<unknown>);
  };
