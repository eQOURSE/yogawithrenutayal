import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiNoContentResponse, ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ObjectId } from 'mongodb';
import { ZodResponse } from 'nestjs-zod';
import { AppError } from '../../core/errors/app-error';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RequirePermission, SensitiveStaffAction, StudentAuth } from '../access/access.decorators';
import type { StaffPrincipal } from '../staff/staff.types';
import {
  AdminFreeVideoDto,
  AdminFreeVideoListDto,
  AdminFreeVideoQueryDto,
  CreateFreeVideoDto,
  EditFreeVideoDto,
  EmptyFreeVideoDto,
  FreeVideoCategoriesDto,
  LookupFreeVideoDto,
  LookupFreeVideoInputDto,
  StudentFreeVideoDto,
  StudentFreeVideoListDto,
  StudentFreeVideoQueryDto,
} from './free-video.schemas';
import { FreeVideoService } from './free-video.service';
import { FreeVideoLookupService } from './free-video-lookup.service';

type StaffRequest = { staff: StaffPrincipal };

function noQuery(query: Record<string, unknown>) {
  if (Object.keys(query).length > 0)
    throw new AppError('VALIDATION_FAILED', 'Unexpected free video query', 400);
}

function actor(request: StaffRequest, query: Record<string, unknown>) {
  noQuery(query);
  const staffId = new ObjectId(request.staff.staffId);
  return { staffId, audit: { type: 'staff' as const, staffId } };
}

const validation = { status: 400, description: 'VALIDATION_FAILED' };
const notFound = { status: 404, description: 'NOT_FOUND' };
const categoryNotFound = { status: 422, description: 'CATEGORY_NOT_FOUND' };
const auditUnavailable = { status: 503, description: 'AUDIT_CHAIN_UNAVAILABLE' };

function StaffErrors(...errors: Parameters<typeof ApiErrorResponses>) {
  return ApiErrorResponses(
    { status: 401, description: 'Staff session or required reauthentication invalid' },
    { status: 403, description: 'Permission denied or CSRF token invalid' },
    ...errors,
  );
}

function StudentErrors(...errors: Parameters<typeof ApiErrorResponses>) {
  return ApiErrorResponses(
    { status: 401, description: 'Student session and Firebase ID token required' },
    { status: 403, description: 'STUDENT_ACCESS_DENIED or STUDENT_PENDING_DELETION' },
    ...errors,
  );
}

@ApiTags('Admin free videos')
@Controller('admin/free-videos')
@RequirePermission('free-videos.manage')
export class AdminFreeVideoController {
  constructor(
    private readonly videos: FreeVideoService,
    private readonly metadata: FreeVideoLookupService,
  ) {}

  @Post('lookup')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: LookupFreeVideoDto })
  @StaffErrors(
    validation,
    {
      status: 422,
      description: 'YOUTUBE_URL_INVALID, YOUTUBE_VIDEO_NOT_FOUND or YOUTUBE_VIDEO_NOT_EMBEDDABLE',
    },
    { status: 502, description: 'YOUTUBE_LOOKUP_FAILED' },
    { status: 503, description: 'YOUTUBE_LOOKUP_UNAVAILABLE' },
  )
  lookup(@Body() body: LookupFreeVideoInputDto, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.metadata.lookup(body.youtubeUrl);
  }

  @Get()
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: AdminFreeVideoListDto })
  @StaffErrors(validation, notFound)
  list(@Query() query: AdminFreeVideoQueryDto) {
    return this.videos.adminList(query);
  }

  @Get('categories')
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: FreeVideoCategoriesDto })
  @StaffErrors(validation)
  categories(@Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.videos.adminCategories();
  }

  @Get(':id')
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: AdminFreeVideoDto })
  @StaffErrors(validation, notFound)
  detail(@Param('id') id: string, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.videos.adminDetail(id);
  }

  @Post()
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.CREATED, type: AdminFreeVideoDto })
  @StaffErrors(
    validation,
    { status: 422, description: 'CATEGORY_NOT_FOUND or YOUTUBE_URL_INVALID' },
    { status: 409, description: 'FREE_VIDEO_DUPLICATE' },
    auditUnavailable,
  )
  create(
    @Body() body: CreateFreeVideoDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.videos.create(body, actor(request, query));
  }

  @Patch(':id')
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: AdminFreeVideoDto })
  @StaffErrors(validation, notFound, categoryNotFound, auditUnavailable)
  edit(
    @Param('id') id: string,
    @Body() body: EditFreeVideoDto,
    @Req() request: StaffRequest,
    @Query() query: Record<string, unknown>,
  ) {
    return this.videos.edit(id, body, actor(request, query));
  }

  @Post(':id/publish')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: AdminFreeVideoDto })
  @StaffErrors(validation, notFound, auditUnavailable)
  publish(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Body() _body: EmptyFreeVideoDto,
    @Query() query: Record<string, unknown>,
  ) {
    return this.videos.setStatus(id, 'published', actor(request, query));
  }

  @Post(':id/unpublish')
  @HttpCode(HttpStatus.OK)
  @ApiSecurity({ 'staff-session': [], 'csrf-token': [] })
  @ZodResponse({ status: HttpStatus.OK, type: AdminFreeVideoDto })
  @StaffErrors(validation, notFound, auditUnavailable)
  unpublish(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Body() _body: EmptyFreeVideoDto,
    @Query() query: Record<string, unknown>,
  ) {
    return this.videos.setStatus(id, 'unpublished', actor(request, query));
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @SensitiveStaffAction()
  @ApiOperation({ security: [{ 'staff-session': [], 'csrf-token': [], 'reauth-token': [] }] })
  @ApiNoContentResponse()
  @StaffErrors(validation, notFound, auditUnavailable)
  delete(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Body() _body: EmptyFreeVideoDto,
    @Query() query: Record<string, unknown>,
  ) {
    return this.videos.delete(id, actor(request, query));
  }
}

@ApiTags('Free videos')
@Controller('free-videos')
@StudentAuth()
export class StudentFreeVideoController {
  constructor(private readonly videos: FreeVideoService) {}

  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: StudentFreeVideoListDto })
  @StudentErrors(validation, notFound)
  list(@Query() query: StudentFreeVideoQueryDto) {
    return this.videos.studentList(query);
  }

  @Get('categories')
  @ZodResponse({ status: HttpStatus.OK, type: FreeVideoCategoriesDto })
  @StudentErrors(validation)
  categories(@Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.videos.studentCategories();
  }

  @Get(':id')
  @ZodResponse({ status: HttpStatus.OK, type: StudentFreeVideoDto })
  @StudentErrors(validation, notFound)
  detail(@Param('id') id: string, @Query() query: Record<string, unknown>) {
    noQuery(query);
    return this.videos.studentDetail(id);
  }
}
