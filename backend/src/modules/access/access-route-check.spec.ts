import { AccessRouteCheck } from './access-route-check';
import { ACCESS_METADATA, PublicAdminRoute, RequirePermission } from './access.decorators';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';

describe('AccessRouteCheck (FR-109)', () => {
  function check(controller: object, methods: string[]) {
    const scanner = {
      scanFromPrototype: jest.fn((_instance, _prototype, callback) => methods.forEach(callback)),
    };
    const discovery = { getControllers: jest.fn().mockReturnValue([{ instance: controller }]) };
    return new AccessRouteCheck(discovery as never, scanner as never);
  }

  it('rejects undecorated admin routes and invalid public paths', () => {
    class Undecorated {
      route() {}
    }
    Reflect.defineMetadata(PATH_METADATA, 'admin', Undecorated);
    Reflect.defineMetadata(PATH_METADATA, 'probe', Undecorated.prototype.route);
    expect(() => check(new Undecorated(), ['route']).onModuleInit()).toThrow(/no access declaration/);
    class WrongPublic {
      route() {}
    }
    PublicAdminRoute()(
      WrongPublic.prototype,
      'route',
      Object.getOwnPropertyDescriptor(WrongPublic.prototype, 'route')!,
    );
    Reflect.defineMetadata(PATH_METADATA, 'admin/wrong', WrongPublic);
    Reflect.defineMetadata(PATH_METADATA, 'x', WrongPublic.prototype.route);
    Reflect.defineMetadata(METHOD_METADATA, RequestMethod.GET, WrongPublic.prototype.route);
    expect(() => check(new WrongPublic(), ['route']).onModuleInit()).toThrow(/not sign-in/);
  });

  it('accepts the sign-in public route and class/method declarations', () => {
    class ControllerWithClassDeclaration {
      route() {}
    }
    RequirePermission('roles.manage')(ControllerWithClassDeclaration);
    Reflect.defineMetadata(PATH_METADATA, 'admin', ControllerWithClassDeclaration);
    Reflect.defineMetadata(PATH_METADATA, 'roles', ControllerWithClassDeclaration.prototype.route);
    expect(() => check(new ControllerWithClassDeclaration(), ['route']).onModuleInit()).not.toThrow();
    class SignIn {
      route() {}
    }
    PublicAdminRoute()(
      SignIn.prototype,
      'route',
      Object.getOwnPropertyDescriptor(SignIn.prototype, 'route')!,
    );
    Reflect.defineMetadata(PATH_METADATA, 'admin/auth', SignIn);
    Reflect.defineMetadata(PATH_METADATA, 'sessions', SignIn.prototype.route);
    Reflect.defineMetadata(METHOD_METADATA, RequestMethod.POST, SignIn.prototype.route);
    expect(() => check(new SignIn(), ['route']).onModuleInit()).not.toThrow();
    class Override {
      route() {}
    }
    RequirePermission('roles.manage')(Override);
    PublicAdminRoute()(
      Override.prototype,
      'route',
      Object.getOwnPropertyDescriptor(Override.prototype, 'route')!,
    );
    Reflect.defineMetadata(PATH_METADATA, 'admin/auth', Override);
    Reflect.defineMetadata(PATH_METADATA, 'sessions', Override.prototype.route);
    Reflect.defineMetadata(METHOD_METADATA, RequestMethod.POST, Override.prototype.route);
    expect(() => check(new Override(), ['route']).onModuleInit()).not.toThrow();
    expect(Reflect.getMetadata(ACCESS_METADATA, Override.prototype.route)).toMatchObject({ type: 'public' });
  });

  it('ignores non-admin routes and wrappers without instances (FR-109)', () => {
    class PublicRoute {
      route() {}
    }
    Reflect.defineMetadata(PATH_METADATA, ['v1', 'public'], PublicRoute);
    Reflect.defineMetadata(PATH_METADATA, ['route'], PublicRoute.prototype.route);
    expect(() => check(new PublicRoute(), ['route']).onModuleInit()).not.toThrow();
    const scanner = { scanFromPrototype: jest.fn() };
    const discovery = { getControllers: jest.fn().mockReturnValue([{ instance: undefined }]) };
    expect(() => new AccessRouteCheck(discovery as never, scanner as never).onModuleInit()).not.toThrow();
  });
});
