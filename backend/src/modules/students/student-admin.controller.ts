import { Body, Controller, Get, HttpStatus, Param, Post, Query, Req } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { AccessService } from '../access/access.service';
import { RequirePermission, SensitiveStaffAction } from '../access/access.decorators';
import { StaffRepository } from '../staff/staff.repository';
import type { StaffPrincipal } from '../staff/staff.types';
import { StudentAdminService } from './student-admin.service';

const StatusSchema = z.enum(['active', 'suspended', 'blocked', 'pending_deletion', 'purged']);
const ListQuerySchema = z.object({
  status: StatusSchema.optional(),
  phone: z
    .string()
    .regex(/^\+[1-9]\d{7,14}$/)
    .optional(),
  q: z.string().min(2).max(50).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().optional(),
});
class StudentListQueryDto extends createZodDto(ListQuerySchema) {}
class SuspendDto extends createZodDto(
  z.object({ reason: z.string().min(1).max(500), subscriptionNote: z.string().max(500).optional() }).strict(),
) {}
class ReasonDto extends createZodDto(z.object({ reason: z.string().min(1).max(500) }).strict()) {}

const ListItemSchema = z.object({
  id: z.string(),
  fullName: z.string(),
  phoneNumber: z.string(),
  status: StatusSchema,
  createdAt: z.iso.datetime(),
  lastSignInAt: z.iso.datetime().optional(),
});
const ListResponseSchema = z.object({
  items: z.array(ListItemSchema),
  nextCursor: z.string().optional(),
});
const PersonalDetailSchema = z.object({
  id: z.string(),
  phoneNumber: z.string(),
  fullName: z.string(),
  email: z.string().email(),
  dateOfBirth: z.string(),
  gender: z.enum(['female', 'male', 'other']),
  status: StatusSchema,
  createdAt: z.iso.datetime(),
  statusReason: z.string().optional(),
  statusChangedAt: z.iso.datetime().optional(),
  statusChangedBy: z.string().optional(),
  subscriptionNote: z.string().optional(),
  acceptances: z
    .array(
      z.object({ type: z.string(), version: z.number(), acceptedAt: z.iso.datetime(), source: z.string() }),
    )
    .optional(),
});
const DetailSchema = z.object({
  id: z.string(),
  status: StatusSchema,
  phoneNumber: z.string().optional(),
  fullName: z.string().optional(),
  email: z.string().email().optional(),
  dateOfBirth: z.string().optional(),
  gender: z.enum(['female', 'male', 'other']).optional(),
  createdAt: z.iso.datetime(),
  purgedAt: z.iso.datetime().optional(),
  statusReason: z.string().optional(),
  statusChangedAt: z.iso.datetime().optional(),
  statusChangedBy: z.string().optional(),
  subscriptionNote: z.string().optional(),
  acceptances: PersonalDetailSchema.shape.acceptances,
});
class StudentListResponseDto extends createZodDto(ListResponseSchema) {}
class StudentDetailResponseDto extends createZodDto(DetailSchema) {}

@ApiTags('Admin students')
@Controller('admin/students')
export class StudentAdminController {
  constructor(
    private readonly service: StudentAdminService,
    private readonly staff: StaffRepository,
    private readonly access: AccessService,
  ) {}

  @Get()
  @RequirePermission('students.read')
  @ZodResponse({ status: HttpStatus.OK, type: StudentListResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid query' },
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
  )
  list(@Query() query: StudentListQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @RequirePermission('students.read')
  @ZodResponse({ status: HttpStatus.OK, type: StudentDetailResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Student not found' },
  )
  async detail(@Param('id') id: string, @Req() request: { staff?: StaffPrincipal }) {
    const principal = request.staff!;
    const account = await this.staff.findById(new ObjectId(principal.staffId));
    const permissions = account ? await this.access.effectivePermissions(account) : [];
    return this.service.detail(id, principal.isSuperAdmin || permissions.includes('audit.read'));
  }

  @Post(':id/suspend')
  @RequirePermission('students.suspend')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StudentDetailResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid reason' },
    { status: 401, description: 'Staff session or reauthentication invalid' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Student not found' },
    { status: 409, description: 'Invalid state' },
  )
  suspend(@Param('id') id: string, @Body() body: SuspendDto, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.suspend(id, request.staff!.staffId, body.reason, body.subscriptionNote);
  }

  @Post(':id/lift-suspension')
  @RequirePermission('students.suspend')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StudentDetailResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid reason' },
    { status: 401, description: 'Staff session or reauthentication invalid' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Student not found' },
    { status: 409, description: 'Invalid state' },
  )
  lift(@Param('id') id: string, @Body() body: ReasonDto, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.liftSuspension(id, request.staff!.staffId, body.reason);
  }

  @Post(':id/block')
  @RequirePermission('students.suspend')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StudentDetailResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid reason' },
    { status: 401, description: 'Staff session or reauthentication invalid' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Student not found' },
    { status: 409, description: 'Invalid state' },
  )
  block(@Param('id') id: string, @Body() body: ReasonDto, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.block(id, request.staff!.staffId, body.reason);
  }

  @Post(':id/unblock')
  @RequirePermission('students.suspend')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: StudentDetailResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid reason' },
    { status: 401, description: 'Staff session or reauthentication invalid' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Student not found' },
    { status: 409, description: 'Invalid state' },
  )
  unblock(@Param('id') id: string, @Body() body: ReasonDto, @Req() request: { staff?: StaffPrincipal }) {
    return this.service.unblock(id, request.staff!.staffId, body.reason);
  }
}
