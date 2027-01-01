import { Module } from '@nestjs/common';
import { ClockModule } from '../core/clock/clock.module';
import { JobRegistry } from './job-registry';
import { JobQueue } from './job-queue';
import { RecurringScheduler } from './scheduler';

@Module({
  imports: [ClockModule],
  providers: [JobQueue, JobRegistry, RecurringScheduler],
  exports: [JobQueue, JobRegistry, RecurringScheduler],
})
export class JobsCoreModule {}
