import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query, Req } from '@nestjs/common';
import type { Request } from 'express';
import type { StaffPrincipal } from '../staff/staff.types';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RequirePermission, SensitiveStaffAction } from './access.decorators';
import { RolesService } from './roles.service';

const RoleInput = z.object({
  name: z.string().min(2).max(60),
  description: z.string().max(200),
  permissions: z.array(z.string()),
});
class RoleInputDto extends createZodDto(RoleInput) {}
class RoleUpdateDto extends createZodDto(RoleInput.partial()) {}
export const PermissionCatalogueItemSchema = z.object({
  key: z.string(),
  group: z.string(),
  description: z.string(),
});
export const PermissionCatalogueSchema = z.array(PermissionCatalogueItemSchema);
export const RoleSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string(),
  permissions: z.array(z.string()),
  status: z.enum(['active', 'archived']),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export const RoleListSchema = z.array(RoleSchema);
class PermissionCatalogueResponseDto extends createZodDto(PermissionCatalogueSchema) {}
class RoleResponseDto extends createZodDto(RoleSchema) {}
class RoleListResponseDto extends createZodDto(RoleListSchema) {}

@ApiTags('Admin roles')
@Controller('admin')
export class RolesController {
  constructor(private readonly service: RolesService) {}

  @Get('permissions')
  @RequirePermission('roles.manage')
  @ZodResponse({ status: HttpStatus.OK, type: PermissionCatalogueResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  permissions() {
    return this.service.catalogue();
  }

  @Get('roles')
  @RequirePermission('roles.manage')
  @ZodResponse({ status: HttpStatus.OK, type: RoleListResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  roles(@Query('status') status?: string) {
    return this.service.list(status === 'archived' ? 'archived' : status === 'active' ? 'active' : undefined);
  }

  @Post('roles')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: RoleResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 409, description: 'Role name conflict' },
  )
  create(@Body() body: RoleInputDto, @Req() request?: Request & { staff?: StaffPrincipal }) {
    return this.service.create(body, request?.staff);
  }

  @Patch('roles/:id')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: RoleResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Role not found' },
  )
  update(
    @Param('id') id: string,
    @Body() body: RoleUpdateDto,
    @Req() request?: Request & { staff?: StaffPrincipal },
  ) {
    return this.service.update(id, body, request?.staff);
  }

  @Post('roles/:id/archive')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: RoleResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  archive(@Param('id') id: string, @Req() request?: Request & { staff?: StaffPrincipal }) {
    return this.service.archive(id, request?.staff);
  }

  @Post('roles/:id/restore')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: RoleResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  restore(@Param('id') id: string, @Req() request?: Request & { staff?: StaffPrincipal }) {
    return this.service.restore(id, request?.staff);
  }
}
