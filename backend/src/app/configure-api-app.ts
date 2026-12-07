import { INestApplication, VersioningType } from '@nestjs/common';

/**
 * Shared HTTP setup for main.api.ts and the e2e test harness, so tests exercise
 * the same routing and middleware as production.
 */
export function configureApiApp<T extends INestApplication>(app: T): T {
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();
  return app;
}
