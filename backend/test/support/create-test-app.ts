import { Type } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { ApiModule } from '../../src/api.module';
import { configureApiApp } from '../../src/app/configure-api-app';
import type { AppConfig } from '../../src/core/config/config.schema';
import { APP_CONFIG } from '../../src/core/config/config.tokens';
import { LOG_DESTINATION } from '../../src/core/logging/logging.tokens';
import { MemoryLogStream } from './memory-log-stream';
import { testConfig } from './test-config';

export interface TestAppOptions {
  config?: Partial<AppConfig>;
  /** Extra controllers mounted only in tests (e.g. validation probes). */
  controllers?: Type[];
  /** Hook to override providers (fakes for Firebase, S3, clock, ...) before compiling. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

export interface TestApp {
  app: NestExpressApplication;
  logs: MemoryLogStream;
}

/** Boots the API module exactly as main.api.ts does, minus the HTTP listener. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const logs = new MemoryLogStream();
  let builder = Test.createTestingModule({ imports: [ApiModule], controllers: options.controllers ?? [] })
    .overrideProvider(APP_CONFIG)
    .useValue(testConfig(options.config))
    .overrideProvider(LOG_DESTINATION)
    .useValue(logs);
  if (options.override) builder = options.override(builder);
  const moduleRef = await builder.compile();
  const app = configureApiApp(moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true }));
  await app.init();
  return { app, logs };
}
