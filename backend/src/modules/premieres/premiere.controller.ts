import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ObjectId } from 'mongodb';
import { ZodResponse } from 'nestjs-zod';
import { AppError } from '../../core/errors/app-error';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RequirePermission, StudentAuth } from '../access/access.decorators';
import { MediaService } from '../media/media.service';
import { MediaOptionsDto, MediaOptionsQueryDto } from '../media/media.schemas';
import type { StaffPrincipal } from '../staff/staff.types';
import type { StudentPrincipal } from '../students/student.types';
import {
  BulkPremiereDto,
  EmptyPremiereInputDto,
  FallbackInputDto,
  FallbackListDto,
  PremiereDayDto,
  PremiereDaysDto,
  PremiereRangeDto,
  ReplacePremiereDto,
  SchedulePremiereDto,
  TodayPremiereDto,
} from './premiere.schemas';
import { PremiereService, type PremiereActor } from './premiere.service';

type StaffRequest = { staff: StaffPrincipal };

function noQuery(query: Record<string, unknown>): void {
  if (Object.keys(query).length) throw new AppError('VALIDATION_FAILED', 'Unexpected premiere query', 400);
}

function staffActor(request: StaffRequest, query: Record<string, unknown>): PremiereActor {
  noQuery(query);
  const staffId = new ObjectId(request.staff.staffId);
  return { staffId, audit: { type: 'staff', staffId } };
}

const validation = { status: 400, description: 'VALIDATION_FAILED' };
const missing = { status: 404, description: 'NOT_FOUND' };
const locked = { status: 409, description: 'PREMIERE_DAY_LOCKED' };
const scheduleConflict = { status: 409, description: 'PREMIERE_DAY_TAKEN or PREMIERE_DAY_LOCKED' };
const schedulingInvalid = { status: 422, description: 'MEDIA_NOT_PLAYABLE or PREMIERE_DAY_OUT_OF_RANGE' };
const unplayable = { status: 422, description: 'MEDIA_NOT_PLAYABLE' };
const auditUnavailable = { status: 503, description: 'AUDIT_CHAIN_UNAVAILABLE' };

function StaffErrors(...errors: Parameters<typeof ApiErrorResponses>) {
  return ApiErrorResponses(
    { status: 401, description: 'Staff session required' },
    { status: 403, description: 'Permission denied or CSRF token missing or invalid' },
    ...errors,
  );
}

@ApiTags('Admin premieres')
@Controller('admin/premieres')
@RequirePermission('premieres.schedule')
export class AdminPremiereController {
  constructor(
    private readonly service: PremiereService,
    private readonly media: MediaService,
  ) {}

  @Get('media-options')
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: MediaOptionsDto })
  @StaffErrors(validation)
  mediaOptions(@Query() query: MediaOptionsQueryDto) {
    return this.media.mediaOptions(query);
  }

  @Get()
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: PremiereDaysDto })
  @StaffErrors(validation)
  list(@Query() query: PremiereRangeDto) {
    return this.service.list(query);
  }

  @Post()
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.CREATED, type: PremiereDayDto })
  @StaffErrors(validation, scheduleConflict, schedulingInvalid, auditUnavailable)
  schedule(
    @Body() input: SchedulePremiereDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.schedule(input, staffActor(request, query));
  }

  @Post('bulk')
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.CREATED, type: PremiereDaysDto })
  @StaffErrors(validation, scheduleConflict, schedulingInvalid, auditUnavailable)
  bulk(
    @Body() input: BulkPremiereDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.bulk(input.items, staffActor(request, query));
  }

  @Get('fallback')
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: FallbackListDto })
  @StaffErrors(validation)
  fallback(@Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.service.fallback();
  }

  @Put('fallback')
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: FallbackListDto })
  @StaffErrors(validation, unplayable, auditUnavailable)
  async updateFallback(
    @Body() input: FallbackInputDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return (await this.service.updateFallback(input.mediaIds, staffActor(request, query))).response;
  }

  @Patch(':istDay')
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: PremiereDayDto })
  @StaffErrors(validation, missing, locked, unplayable, auditUnavailable)
  replace(
    @Param('istDay') istDay: string,
    @Body() input: ReplacePremiereDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.replace(istDay, input.mediaId, staffActor(request, query));
  }

  @Post(':istDay/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: PremiereDayDto })
  @StaffErrors(validation, missing, locked, auditUnavailable)
  cancel(
    @Param('istDay') istDay: string,
    @Body() _body: EmptyPremiereInputDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.service.cancel(istDay, staffActor(request, query));
  }
}

@ApiTags('Premiere')
@Controller('premiere')
@StudentAuth()
export class StudentPremiereController {
  constructor(private readonly service: PremiereService) {}

  @Get('today')
  @ZodResponse({ status: HttpStatus.OK, type: TodayPremiereDto })
  @ApiErrorResponses(
    validation,
    { status: 401, description: 'Student session required' },
    { status: 403, description: 'SUBSCRIPTION_REQUIRED, STUDENT_ACCESS_DENIED or STUDENT_PENDING_DELETION' },
    { status: 404, description: 'PREMIERE_UNAVAILABLE' },
  )
  today(@Query() query: Record<string, unknown>, @Req() request: { student: StudentPrincipal }) {
    noQuery(query);
    return this.service.today(request.student.accountId);
  }
}
