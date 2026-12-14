import { Injectable, OnModuleInit, RequestMethod } from '@nestjs/common';
import { DiscoveryService, MetadataScanner } from '@nestjs/core';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { ACCESS_METADATA, type AccessDeclaration } from './access.decorators';
import { isAdminRoute } from './admin-route';

@Injectable()
export class AccessRouteCheck implements OnModuleInit {
  constructor(
    private readonly discovery: DiscoveryService,
    private readonly scanner: MetadataScanner,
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
        if (methodPaths.length > 1 && controllerPaths.some((path) => this.isAdminPath(path)))
          throw new Error(`Admin route ${instance.constructor.name}.${methodName} has multiple paths`);
        const controllerPath = controllerPaths[0] ?? '';
        const methodPath = methodPaths[0] ?? '';
        const fullPath = `/v1/${controllerPath}/${methodPath}`.replace(/\/+/g, '/');
        const routeContext = { getClass: () => instance.constructor } as never;
        if (!isAdminRoute(routeContext)) return;
        const declaration = (Reflect.getMetadata(ACCESS_METADATA, method) ??
          Reflect.getMetadata(ACCESS_METADATA, instance.constructor)) as AccessDeclaration | undefined;
        if (!declaration)
          throw new Error(`Admin route ${instance.constructor.name}.${methodName} has no access declaration`);
        if (declaration.type === 'public') {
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
