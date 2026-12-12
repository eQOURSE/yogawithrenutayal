import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiModule } from '../src/api.module';
import { configureApiApp } from '../src/app/configure-api-app';
import { buildOpenApiDocument, serializeOpenApi } from '../src/app/openapi';

async function main(): Promise<void> {
  process.env.APP_ENV ??= 'test';
  process.env.MONGODB_URI ??= 'mongodb://127.0.0.1:1/openapi';
  process.env.MONGODB_DB ??= 'openapi';
  process.env.FIREBASE_PROJECT_ID ??= 'yoga-test';
  process.env.JOBS_AUTOSTART ??= 'false';
  process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS ??= '500';

  const app = await NestFactory.create<NestExpressApplication>(ApiModule, {
    logger: false,
    abortOnError: false,
  });
  try {
    configureApiApp(app);
    app.useLogger(false);
    await app.init();
    const document = serializeOpenApi(buildOpenApiDocument(app));
    const directory = path.resolve(__dirname, '../../docs/api');
    await mkdir(directory, { recursive: true });
    await writeFile(path.join(directory, 'openapi.json'), document, 'utf8');
  } finally {
    await app.close();
  }
  process.stdout.write('wrote docs/api/openapi.json\n');
}

void main().catch(() => {
  process.stderr.write('OpenAPI export failed\n');
  process.exitCode = 1;
});
