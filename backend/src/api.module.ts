import { Module } from '@nestjs/common';
import { HealthModule } from './modules/health/health.module';

/** Root module for the REST API process (main.api.ts). */
@Module({ imports: [HealthModule] })
export class ApiModule {}
