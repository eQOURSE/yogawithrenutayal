import 'reflect-metadata';
import { mkdir, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path, { join } from 'node:path';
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
  process.env.STAFF_CSRF_SECRET ??= 'test-only-staff-csrf-secret-0123456789012345';
  process.env.JOBS_AUTOSTART ??= 'false';
  process.env.DEV_ENTITLE_ALL_STUDENTS ??= 'false';
  process.env.MONGODB_SERVER_SELECTION_TIMEOUT_MS ??= '500';
  process.env.STORAGE_DRIVER ??= 'local';
  process.env.LOCAL_STORAGE_ROOT ??= join(tmpdir(), 'yoga-openapi-storage');
  process.env.STORAGE_SIGNING_SECRET ??= 'test-storage-signing-secret-0123456789012345';
  process.env.STORAGE_PUBLIC_BASE_URL ??= 'http://127.0.0.1:3000';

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

void main().catch((error: unknown) => {
  const errorName = error instanceof Error ? error.name : 'UnknownError';
  process.stderr.write(`OpenAPI export failed (${errorName})\n`);
  process.exitCode = 1;
});
