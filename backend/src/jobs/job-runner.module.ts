import { Inject, Module, type BeforeApplicationShutdown, type OnApplicationBootstrap } from '@nestjs/common';
import type { AppConfig } from '../core/config/config.schema';
import { APP_CONFIG } from '../core/config/config.tokens';
import { DiagnosticJob } from './diagnostic.job';
import { JobRegistry } from './job-registry';
import { JobRunner } from './job-runner';
import { JobsCoreModule } from './jobs-core.module';
import { RecurringScheduler } from './scheduler';

@Module({
  imports: [JobsCoreModule],
  providers: [JobRegistry, JobRunner, RecurringScheduler, DiagnosticJob],
})
export class JobRunnerModule implements OnApplicationBootstrap, BeforeApplicationShutdown {
  constructor(
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly registry: JobRegistry,
    private readonly runner: JobRunner,
    private readonly diagnostic: DiagnosticJob,
  ) {}

  onApplicationBootstrap(): void {
    if (this.config.APP_ENV === 'dev' || this.config.APP_ENV === 'test') {
      this.registry.register(this.diagnostic);
    }
    if (this.config.JOBS_AUTOSTART) this.runner.start();
  }

  beforeApplicationShutdown(): Promise<void> {
    return this.runner.stop();
  }
}
