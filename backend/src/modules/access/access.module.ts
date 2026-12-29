import { forwardRef, Module } from '@nestjs/common';
import { APP_GUARD, DiscoveryModule } from '@nestjs/core';
import { IdentityModule } from '../identity/identity.module';
import { StaffModule } from '../staff/staff.module';
import { AccessGuard } from './access.guard';
import { AccessRouteCheck } from './access-route-check';
import { AccessService } from './access.service';
import { RolesRepository } from './roles.repository';
import { RolesService } from './roles.service';
import { RolesController } from './roles.controller';
import { StaffManagementService } from '../staff/staff-management.service';
import { StaffManagementController } from '../staff/staff-management.controller';
import { StaffAuthGuard } from '../staff/staff.guard';
import { AuditModule } from '../audit/audit.module';
import { StudentModule } from '../students/student.module';
import { StudentAuthGuard } from '../students/student-auth.guard';
import { StudentAdminController } from '../students/student-admin.controller';
import { StudentAdminService } from '../students/student-admin.service';
import { ContentModule } from '../content/content.module';

@Module({
  imports: [
    DiscoveryModule,
    IdentityModule,
    forwardRef(() => StaffModule),
    AuditModule,
    StudentModule,
    ContentModule,
  ],
  controllers: [RolesController, StaffManagementController, StudentAdminController],
  providers: [
    RolesRepository,
    AccessService,
    RolesService,
    AccessGuard,
    AccessRouteCheck,
    StaffManagementService,
    StudentAdminService,
    { provide: APP_GUARD, useExisting: StaffAuthGuard },
    { provide: APP_GUARD, useExisting: AccessGuard },
    { provide: APP_GUARD, useExisting: StudentAuthGuard },
  ],
  exports: [RolesRepository, AccessService, AccessGuard, StaffManagementService],
})
export class AccessModule {}
