import { Module, type OnModuleInit } from '@nestjs/common';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { JobsCoreModule } from '../../jobs/jobs-core.module';
import { JobRegistry } from '../../jobs/job-registry';
import { RecurringScheduler } from '../../jobs/scheduler';
import { AuditModule } from '../audit/audit.module';
import { FirebaseUserAdmin, FirebaseUserAdminImpl } from '../../platform/firebase/firebase-user-admin';
import type { AppConfig } from '../../core/config/config.schema';
import { StudentModule } from './student.module';
import { PersonalDataPurgerRegistry } from './personal-data-purger.registry';
import { StudentPersonalDataPurger } from './student-personal-data-purger';
import { StudentPurgeDueJob, StudentPurgeJob, studentPurgeDueDefinition } from './student-purge.jobs';
import { StudentPurgeService } from './student-purge.service';

@Module({
  imports: [StudentModule, AuditModule, JobsCoreModule],
  providers: [
    PersonalDataPurgerRegistry,
    StudentPersonalDataPurger,
    StudentPurgeService,
    StudentPurgeJob,
    StudentPurgeDueJob,
    {
      provide: FirebaseUserAdmin,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new FirebaseUserAdminImpl(config, 'yoga-student-purge'),
    },
    {
      provide: 'STUDENT_PURGER_REGISTRY_READY',
      inject: [PersonalDataPurgerRegistry, StudentPersonalDataPurger],
      useFactory: (registry: PersonalDataPurgerRegistry, purger: StudentPersonalDataPurger) => {
        registry.register(purger);
        return true;
      },
    },
  ],
  exports: [StudentPurgeService, StudentPurgeJob, StudentPurgeDueJob],
})
export class StudentPurgeModule implements OnModuleInit {
  constructor(
    private readonly registry: JobRegistry,
    private readonly scheduler: RecurringScheduler,
    private readonly purgeJob: StudentPurgeJob,
    private readonly purgeDueJob: StudentPurgeDueJob,
  ) {}

  onModuleInit(): void {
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
  }
}
