import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { Logger } from 'nestjs-pino';
import { ApiModule } from './api.module';
import { configureApiApp } from './app/configure-api-app';
import type { AppConfig } from './core/config/config.schema';
import { APP_CONFIG } from './core/config/config.tokens';
import { loadLocalEnvFile } from './core/config/load-local-env';

async function bootstrap(): Promise<void> {
  loadLocalEnvFile();
  const app = configureApiApp(
    await NestFactory.create<NestExpressApplication>(ApiModule, { bufferLogs: true }),
  );
  const { PORT } = app.get<AppConfig>(APP_CONFIG);
  await app.listen(PORT);
  app.get(Logger).log(`API listening on port ${PORT}`, 'Bootstrap');
}

void bootstrap();
