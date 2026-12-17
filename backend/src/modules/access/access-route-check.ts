import { Injectable, OnModuleInit, RequestMethod } from '@nestjs/common';
import { DiscoveryService, MetadataScanner, Reflector } from '@nestjs/core';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import {
  ACCESS_DECLARATIONS_METADATA,
  ACCESS_METADATA,
  resolveAccessDeclaration,
  type AccessDeclaration,
} from './access.decorators';

@Injectable()
export class AccessRouteCheck implements OnModuleInit {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
    private readonly reflector: Reflector,
  ) {}

  onModuleInit(): void {
    for (const wrapper of this.discovery.getControllers()) {
      const instance = wrapper.instance as object | undefined;
      if (!instance) continue;
      const prototype = Object.getPrototypeOf(instance) as Record<string, unknown>;
      const controllerPaths = this.paths(Reflect.getMetadata(PATH_METADATA, instance.constructor) as unknown);
      if (controllerPaths.length > 1 && controllerPaths.some((path) => this.isAdminPath(path)))
        throw new Error(`Admin controller ${instance.constructor.name} has multiple paths`);
      this.scanner.scanFromPrototype(instance, prototype, (methodName) => {
        const method = prototype[methodName] as object;
        const methodPaths = this.paths(Reflect.getMetadata(PATH_METADATA, method) as unknown);
        if (methodPaths.length === 0 && Reflect.getMetadata(METHOD_METADATA, method) === undefined) return;
        if (methodPaths.length > 1 && controllerPaths.some((path) => this.isAdminPath(path)))
          throw new Error(`Admin route ${instance.constructor.name}.${methodName} has multiple paths`);
        const controllerPath = controllerPaths[0] ?? '';
        const methodPath = methodPaths[0] ?? '';
        const fullPath = `/v1/${controllerPath}/${methodPath}`.replace(/\/+/g, '/');
        const methodDeclarations = (Reflect.getOwnMetadata(
          ACCESS_DECLARATIONS_METADATA,
          prototype,
          methodName,
        ) as AccessDeclaration[] | undefined) ?? [
          Reflect.getOwnMetadata(ACCESS_METADATA, method) as AccessDeclaration | undefined,
        ];
        const classDeclarations = (Reflect.getOwnMetadata(
          ACCESS_DECLARATIONS_METADATA,
          instance.constructor,
        ) as AccessDeclaration[] | undefined) ?? [
          Reflect.getOwnMetadata(ACCESS_METADATA, instance.constructor) as AccessDeclaration | undefined,
        ];
        const declarations = [...methodDeclarations, ...classDeclarations].filter(
          (declaration): declaration is AccessDeclaration => declaration !== undefined,
        );
        if (declarations.length === 0)
          throw new Error(`Route ${instance.constructor.name}.${methodName} has no access declaration`);
        if (declarations.length > 1)
          throw new Error(
            `Route ${instance.constructor.name}.${methodName} has multiple access declarations`,
          );
        const declaration = resolveAccessDeclaration(this.reflector, method, instance.constructor);
        if (!declaration)
          throw new Error(`Route ${instance.constructor.name}.${methodName} has no access declaration`);
        const adminPath = fullPath === '/v1/admin' || fullPath.startsWith('/v1/admin/');
        if (
          adminPath &&
          (declaration.type === 'student' ||
            (declaration.type === 'public' && declaration.scope === 'public'))
        )
          throw new Error(
            `Route ${instance.constructor.name}.${methodName} has a non-admin declaration not allowed`,
          );
        if (
          !adminPath &&
          (declaration.type === 'permission' ||
            declaration.type === 'self' ||
            (declaration.type === 'public' && declaration.scope === 'admin'))
        )
          throw new Error(
            `Route ${instance.constructor.name}.${methodName} has an admin declaration not allowed`,
          );
        if (declaration.type === 'public' && declaration.scope === 'admin') {
          const httpMethod = Reflect.getMetadata(METHOD_METADATA, method) as RequestMethod | undefined;
          if (httpMethod !== RequestMethod.POST || fullPath !== '/v1/admin/auth/sessions')
            throw new Error(`Public admin route ${instance.constructor.name}.${methodName} is not sign-in`);
        }
      });
    }
  }

  private paths(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
  }

  private isAdminPath(value: string): boolean {
    const normalized = value.replace(/^\/+|\/+$/g, '').toLowerCase();
    return normalized === 'admin' || normalized.startsWith('admin/');
  }
}
