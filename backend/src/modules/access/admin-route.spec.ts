import 'reflect-metadata';
import { ExecutionContext } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';
import { isAdminRoute } from './admin-route';

describe('isAdminRoute (FR-109)', () => {
  function context(path: string): ExecutionContext {
    class Controller {}
    Reflect.defineMetadata(PATH_METADATA, path, Controller);
    return { getClass: () => Controller } as unknown as ExecutionContext;
  }

  it.each([
    ['admin', true],
    ['/admin/', true],
    ['Admin/staff', true],
    ['administrator', false],
    ['health', false],
  ])('normalizes %s to %s', (path, expected) => {
    expect(isAdminRoute(context(path))).toBe(expected);
  });
});
