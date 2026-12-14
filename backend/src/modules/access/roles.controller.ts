import { Body, Controller, Get, HttpStatus, Param, Patch, Post, Query } from '@nestjs/common';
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
  create(@Body() body: RoleInputDto) {
    return this.service.create(body);
  }

  @Patch('roles/:id')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: RoleResponseDto })
  @ApiErrorResponses(
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Role not found' },
  )
  update(@Param('id') id: string, @Body() body: RoleUpdateDto) {
    return this.service.update(id, body);
  }

  @Post('roles/:id/archive')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: RoleResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  archive(@Param('id') id: string) {
    return this.service.archive(id);
  }

  @Post('roles/:id/restore')
  @RequirePermission('roles.manage')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: RoleResponseDto })
  @ApiErrorResponses({ status: 403, description: 'Permission denied' })
  restore(@Param('id') id: string) {
    return this.service.restore(id);
  }
}
