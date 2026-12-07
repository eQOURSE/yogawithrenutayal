import { Module } from '@nestjs/common';
import { ConfigModule } from './core/config/config.module';
import { HttpCoreModule } from './core/http/http-core.module';
import { LoggingModule } from './core/logging/logging.module';
import { HealthModule } from './modules/health/health.module';

/** Root module for the REST API process (main.api.ts). */
@Module({ imports: [ConfigModule, LoggingModule, HttpCoreModule, HealthModule] })
export class ApiModule {}
