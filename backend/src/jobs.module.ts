import { Module } from '@nestjs/common';
import { ClockModule } from './core/clock/clock.module';
import { ConfigModule } from './core/config/config.module';
import { LoggingModule } from './core/logging/logging.module';

/** Root module for the background job process (main.jobs.ts). No HTTP listener. */
@Module({ imports: [ConfigModule, ClockModule, LoggingModule] })
export class JobsModule {}
