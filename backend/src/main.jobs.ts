import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { JobsModule } from './jobs.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.createApplicationContext(JobsModule);
  app.enableShutdownHooks();
  await app.init();
  new Logger('Bootstrap').log('Job process ready');
}

void bootstrap();
