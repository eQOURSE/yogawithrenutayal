import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { JobsCoreModule } from '../../jobs/jobs-core.module';
import { AuditModule } from '../audit/audit.module';
import { FirebaseUserAdmin, FirebaseUserAdminImpl } from '../../platform/firebase/firebase-user-admin';
import type { AppConfig } from '../../core/config/config.schema';
import { StudentModule } from './student.module';
import { PersonalDataPurgerRegistry } from './personal-data-purger.registry';
import { StudentPersonalDataPurger } from './student-personal-data-purger';
import { StudentPurgeDueJob, StudentPurgeJob } from './student-purge.jobs';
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
export class StudentPurgeModule {}
