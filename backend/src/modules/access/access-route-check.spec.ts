import { AccessRouteCheck } from './access-route-check';
import { ACCESS_METADATA, PublicAdminRoute, RequirePermission } from './access.decorators';
import { METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { RequestMethod, SetMetadata } from '@nestjs/common';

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

  it('FR-003 rejects an undecorated non-admin route and duplicate declarations', () => {
    class UndecoratedPublic {
      route() {}
    }
    Reflect.defineMetadata(PATH_METADATA, 'health', UndecoratedPublic);
    Reflect.defineMetadata(PATH_METADATA, 'live', UndecoratedPublic.prototype.route);
    expect(() => check(new UndecoratedPublic(), ['route']).onModuleInit()).toThrow(
      /UndecoratedPublic\.route.*no access declaration/,
    );

    class Duplicate {
      route() {}
    }
    SetMetadata(ACCESS_METADATA, { type: 'student' })(
      Duplicate.prototype,
      'route',
      Object.getOwnPropertyDescriptor(Duplicate.prototype, 'route')!,
    );
    PublicAdminRoute()(
      Duplicate.prototype,
      'route',
      Object.getOwnPropertyDescriptor(Duplicate.prototype, 'route')!,
    );
    Reflect.defineMetadata(PATH_METADATA, 'admin', Duplicate);
    Reflect.defineMetadata(PATH_METADATA, 'route', Duplicate.prototype.route);
    expect(() => check(new Duplicate(), ['route']).onModuleInit()).toThrow(/multiple access declarations/);
  });

  it('FR-003 rejects student declarations under admin routes and admin declarations outside admin', () => {
    class StudentUnderAdmin {
      route() {}
    }
    SetMetadata(ACCESS_METADATA, { type: 'student' })(
      StudentUnderAdmin.prototype,
      'route',
      Object.getOwnPropertyDescriptor(StudentUnderAdmin.prototype, 'route')!,
    );
    Reflect.defineMetadata(PATH_METADATA, 'admin', StudentUnderAdmin);
    Reflect.defineMetadata(PATH_METADATA, 'route', StudentUnderAdmin.prototype.route);
    expect(() => check(new StudentUnderAdmin(), ['route']).onModuleInit()).toThrow(/not allowed/);

    class AdminOutside {
      route() {}
    }
    RequirePermission('roles.manage')(
      AdminOutside.prototype,
      'route',
      Object.getOwnPropertyDescriptor(AdminOutside.prototype, 'route')!,
    );
    Reflect.defineMetadata(PATH_METADATA, 'health', AdminOutside);
    Reflect.defineMetadata(PATH_METADATA, 'route', AdminOutside.prototype.route);
    expect(() => check(new AdminOutside(), ['route']).onModuleInit()).toThrow(/not allowed/);
  });
});
