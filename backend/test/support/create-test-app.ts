import { Type } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModuleBuilder } from '@nestjs/testing';
import { MongoClient } from 'mongodb';
import { ApiModule } from '../../src/api.module';
import { configureApiApp } from '../../src/app/configure-api-app';
import { Clock } from '../../src/core/clock/clock';
import type { AppConfig } from '../../src/core/config/config.schema';
import { APP_CONFIG } from '../../src/core/config/config.tokens';
import { MIGRATIONS } from '../../src/core/database/migrations';
import { MigrationRunner } from '../../src/core/database/migrations/migration-runner';
import { RUNTIME_ADAPTERS } from '../../src/core/database/mongo-client';
import { MONGO_CLIENT } from '../../src/core/database/mongo.tokens';
import { LOG_DESTINATION } from '../../src/core/logging/logging.tokens';
import { MemoryLogStream } from './memory-log-stream';
import { mongoTestUri, uniqueDbName } from './mongo';
import { testConfig } from './test-config';

export interface TestAppOptions {
  config?: Partial<AppConfig>;
  /** Skip schema setup for tests that intentionally use an unreachable database. */
  skipMigrations?: boolean;
  /** Extra controllers mounted only in tests (e.g. validation probes). */
  controllers?: Type[];
  /** Hook to override providers (fakes for Firebase, S3, clock, ...) before compiling. */
  override?: (builder: TestingModuleBuilder) => TestingModuleBuilder;
}

export interface TestApp {
  app: NestExpressApplication;
  logs: MemoryLogStream;
  dropDatabase: () => Promise<void>;
}

/** Boots the API module exactly as main.api.ts does, minus the HTTP listener. */
export async function createTestApp(options: TestAppOptions = {}): Promise<TestApp> {
  const logs = new MemoryLogStream();
  const config = testConfig({
    MONGODB_URI: mongoTestUri(),
    MONGODB_DB: uniqueDbName('e2e'),
    ...options.config,
  });
  let builder = Test.createTestingModule({ imports: [ApiModule], controllers: options.controllers ?? [] })
    .overrideProvider(APP_CONFIG)
    .useValue(config)
    .overrideProvider(LOG_DESTINATION)
    .useValue(logs);
  if (options.override) builder = options.override(builder);
  const moduleRef = await builder.compile();
  if (!options.skipMigrations) {
    const client = moduleRef.get<MongoClient>(MONGO_CLIENT);
    await client.connect();
    await new MigrationRunner(client.db(config.MONGODB_DB), MIGRATIONS, () =>
      moduleRef.get<Clock>(Clock).now(),
    ).up();
  }
  const app = configureApiApp(moduleRef.createNestApplication<NestExpressApplication>({ bufferLogs: true }));
  await app.init();
  return {
    app,
    logs,
    async dropDatabase() {
      const client = new MongoClient(config.MONGODB_URI, RUNTIME_ADAPTERS);
      try {
        await client.connect();
        await client.db(config.MONGODB_DB).dropDatabase();
      } finally {
        await client.close();
      }
    },
  };
}
