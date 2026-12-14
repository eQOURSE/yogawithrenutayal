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
      const controllerPath = this.path(Reflect.getMetadata(PATH_METADATA, instance.constructor) as unknown);
      this.scanner.scanFromPrototype(instance, prototype, (methodName) => {
        const method = prototype[methodName] as object;
        const methodPath = this.path(Reflect.getMetadata(PATH_METADATA, method) as unknown);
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

  private path(value: unknown): string {
    if (typeof value === 'string') return value;
    if (Array.isArray(value) && typeof value[0] === 'string') return value[0];
    return '';
  }
}
