import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { Logger } from 'nestjs-pino';
import { loadLocalEnvFile } from './core/config/load-local-env';
import { JobsModule } from './jobs.module';

async function bootstrap(): Promise<void> {
  loadLocalEnvFile();
  const app = await NestFactory.createApplicationContext(JobsModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));
  app.enableShutdownHooks();
  await app.init();
  app.get(Logger).log('Job process ready', 'Bootstrap');
}

void bootstrap();
