import type { ExecutionContext } from '@nestjs/common';
import { PATH_METADATA } from '@nestjs/common/constants';

export function isAdminRoute(context: ExecutionContext): boolean {
  const raw = Reflect.getMetadata(PATH_METADATA, context.getClass()) as string | string[] | undefined;
  const controllerPath = Array.isArray(raw) ? raw[0] : raw;
  const normalized = (controllerPath ?? '').replace(/^\/+|\/+$/g, '').toLowerCase();
  return normalized === 'admin' || normalized.startsWith('admin/');
}
