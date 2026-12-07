import { INestApplication } from '@nestjs/common';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { ApiModule } from '../../src/api.module';
import { configureApiApp } from '../../src/app/configure-api-app';

export interface TestAppOptions {
  /** Hook to override providers (fakes for Firebase, S3, clock, ...) before compiling. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

/** Boots the API module exactly as main.api.ts does, minus the HTTP listener. */
export async function createTestApp(options: TestAppOptions = {}): Promise<INestApplication> {
  let builder = Test.createTestingModule({ imports: [ApiModule] });
  if (options.override) builder = options.override(builder);
  const moduleRef = await builder.compile();
  const app = configureApiApp(moduleRef.createNestApplication());
  await app.init();
  return app;
}
