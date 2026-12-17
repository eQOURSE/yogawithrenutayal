import { SetMetadata } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { ApiSecurity } from '@nestjs/swagger';
import type { PermissionKey } from './permissions';

export const ACCESS_METADATA = Symbol('access');
export const ACCESS_DECLARATIONS_METADATA = Symbol('access-declarations');
export const SENSITIVE_METADATA = Symbol('sensitive-staff-action');

export type AccessDeclaration =
  | { type: 'permission'; keys: PermissionKey[] }
  | { type: 'self' }
  | { type: 'public'; scope: 'admin' | 'public' }
  | { type: 'student' };

export function resolveAccessDeclaration(
  reflector: Reflector,
  handler: object,
  controller: object,
): AccessDeclaration | undefined {
  const getAllAndOverride = reflector.getAllAndOverride.bind(reflector) as unknown as (
    metadataKey: string | symbol,
    targets: object[],
  ) => unknown;
  return getAllAndOverride(ACCESS_METADATA, [handler, controller]) as AccessDeclaration | undefined;
}

function accessDeclaration(declaration: AccessDeclaration) {
  return (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    if (key === undefined) {
      const previous =
        (Reflect.getOwnMetadata(ACCESS_DECLARATIONS_METADATA, target) as AccessDeclaration[] | undefined) ??
        [];
      Reflect.defineMetadata(ACCESS_DECLARATIONS_METADATA, [...previous, declaration], target);
    } else {
      const previous =
        (Reflect.getOwnMetadata(ACCESS_DECLARATIONS_METADATA, target, key) as
          AccessDeclaration[] | undefined) ?? [];
      Reflect.defineMetadata(ACCESS_DECLARATIONS_METADATA, [...previous, declaration], target, key);
    }
    SetMetadata(ACCESS_METADATA, declaration)(
      target,
      key as string,
      descriptor as TypedPropertyDescriptor<unknown>,
    );
  };
}

export const RequirePermission = (...keys: PermissionKey[]) =>
  accessDeclaration({ type: 'permission', keys });
export const StaffSelf = () => accessDeclaration({ type: 'self' });
export const PublicAdminRoute = () => accessDeclaration({ type: 'public', scope: 'admin' });
export const PublicRoute = () => accessDeclaration({ type: 'public', scope: 'public' });
export const StudentAuth = () => {
  const declaration = accessDeclaration({ type: 'student' });
  return (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    declaration(target, key, descriptor);
    ApiSecurity('student-session')(target, key as string, descriptor as TypedPropertyDescriptor<unknown>);
  };
};
export const SensitiveStaffAction =
  () => (target: object, key?: string | symbol, descriptor?: PropertyDescriptor) => {
    SetMetadata(SENSITIVE_METADATA, true)(
      target,
      key as string,
      descriptor as TypedPropertyDescriptor<unknown>,
    );
    ApiSecurity('reauth-token')(target, key as string, descriptor as TypedPropertyDescriptor<unknown>);
  };
