import { Inject, Module, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import type { AppConfig } from '../core/config/config.schema';
import { APP_CONFIG } from '../core/config/config.tokens';
import { DiagnosticJob } from './diagnostic.job';
import { JobRegistry } from './job-registry';
import { JobRunner } from './job-runner';
import { JobsCoreModule } from './jobs-core.module';
import { RecurringScheduler } from './scheduler';
import { StudentPurgeModule } from '../modules/students/student-purge.module';
import {
  StudentPurgeDueJob,
  StudentPurgeJob,
  studentPurgeDueDefinition,
} from '../modules/students/student-purge.jobs';

@Module({
  imports: [JobsCoreModule, StudentPurgeModule],
  providers: [JobRegistry, JobRunner, RecurringScheduler, DiagnosticJob],
})
export class JobRunnerModule implements OnApplicationBootstrap, BeforeApplicationShutdown {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly registry: JobRegistry,
    private readonly runner: JobRunner,
    private readonly diagnostic: DiagnosticJob,
    private readonly purgeJob: StudentPurgeJob,
    private readonly purgeDueJob: StudentPurgeDueJob,
    private readonly scheduler: RecurringScheduler,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.APP_ENV === 'dev' || this.config.APP_ENV === 'test') {
      this.registry.register(this.diagnostic);
    }
    this.registry.register(this.purgeJob);
    this.registry.register(this.purgeDueJob);
    this.scheduler.register({
      name: 'student.purge-due',
      kind: 'daily-ist',
      hour: 3,
      minute: 0,
      job: studentPurgeDueDefinition,
      payload: (day) => ({ day }),
    });
    if (this.config.JOBS_AUTOSTART) this.runner.start();
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.runner.stop();
  }
}
