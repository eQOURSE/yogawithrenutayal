import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { MediaModule } from '../media/media.module';
import { AdminPremiereController, StudentPremiereController } from './premiere.controller';
import { PremiereRepository } from './premiere.repository';
import { PremiereService } from './premiere.service';
import { DefaultStudentEntitlement, STUDENT_ENTITLEMENT } from './student-entitlement';

@Module({ providers: [PremiereRepository], exports: [PremiereRepository] })
export class PremierePersistenceModule {}

@Module({
  imports: [AuditModule, MediaModule, PremierePersistenceModule],
  controllers: [AdminPremiereController, StudentPremiereController],
  providers: [PremiereService, { provide: STUDENT_ENTITLEMENT, useClass: DefaultStudentEntitlement }],
  exports: [PremiereService],
})
export class PremiereModule {}
