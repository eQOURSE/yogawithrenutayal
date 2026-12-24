import {
  applyDecorators,
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiOperation, ApiSecurity, ApiTags } from '@nestjs/swagger';
import { ObjectId } from 'mongodb';
import { ZodResponse } from 'nestjs-zod';
import { AppError } from '../../core/errors/app-error';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RequirePermission, SensitiveStaffAction } from '../access/access.decorators';
import type { StaffPrincipal } from '../staff/staff.types';
import {
  VideoCategoryInputDto,
  VideoCategoryPatchDto,
  DifficultyInputDto,
  DifficultyPatchDto,
  MediaDeleteInputDto,
  MediaDetailDto,
  MediaInputDto,
  MediaListDto,
  MediaPatchDto,
  MediaQueryDto,
  TaxonomyDto,
  TaxonomyListDto,
} from './media.schemas';
import { MediaDeletionService } from './media-deletion.service';
import { MediaService } from './media.service';

type StaffRequest = { staff: StaffPrincipal };
function actor(request: StaffRequest) {
  return { type: 'staff' as const, staffId: new ObjectId(request.staff.staffId) };
}

const validation = { status: 400, description: 'VALIDATION_FAILED' };
const missing = { status: 404, description: 'NOT_FOUND' };
const invalidReference = { status: 422, description: 'CATEGORY_NOT_FOUND or DIFFICULTY_NOT_FOUND' };
const unavailable = { status: 503, description: 'Audit unavailable' };

function MediaErrors(...errors: Parameters<typeof ApiErrorResponses>) {
  return ApiErrorResponses(
    { status: 401, description: 'Staff session required' },
    { status: 403, description: 'Permission denied or CSRF token missing or invalid' },
    ...errors,
  );
}

function MediaMutation() {
  return applyDecorators(ApiSecurity({ 'staff-session': [], 'csrf-token': [] }));
}

@ApiTags('Admin media')
@Controller('admin/video-categories')
@RequirePermission('media.manage')
export class VideoCategoryController {
  constructor(private readonly service: MediaService) {}

  @Get()
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyListDto })
  @MediaErrors(validation)
  list(@Query() query: Record<string, unknown>) {
    return this.service.listTaxonomy('video_category', query);
  }

  @Post()
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.CREATED, type: TaxonomyDto })
  @MediaErrors(validation, { status: 409, description: 'CATEGORY_NAME_TAKEN' }, unavailable)
  create(@Body() input: VideoCategoryInputDto, @Req() request: StaffRequest) {
    return this.service.createTaxonomy('video_category', input, actor(request));
  }

  @Patch(':id')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyDto })
  @MediaErrors(validation, missing, { status: 409, description: 'CATEGORY_NAME_TAKEN' }, unavailable)
  update(@Param('id') id: string, @Body() input: VideoCategoryPatchDto, @Req() request: StaffRequest) {
    return this.service.updateTaxonomy('video_category', id, input, actor(request));
  }

  @Post(':id/deactivate')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyDto })
  @MediaErrors(missing, unavailable)
  deactivate(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.setTaxonomyStatus('video_category', id, 'inactive', actor(request));
  }

  @Post(':id/reactivate')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyDto })
  @MediaErrors(missing, unavailable)
  reactivate(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.setTaxonomyStatus('video_category', id, 'active', actor(request));
  }
}

@ApiTags('Admin media')
@Controller('admin/difficulty-levels')
@RequirePermission('media.manage')
export class DifficultyController {
  constructor(private readonly service: MediaService) {}

  @Get()
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyListDto })
  @MediaErrors(validation)
  list(@Query() query: Record<string, unknown>) {
    return this.service.listTaxonomy('difficulty', query);
  }

  @Post()
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.CREATED, type: TaxonomyDto })
  @MediaErrors(validation, { status: 409, description: 'DIFFICULTY_NAME_TAKEN' }, unavailable)
  create(@Body() input: DifficultyInputDto, @Req() request: StaffRequest) {
    return this.service.createTaxonomy('difficulty', input, actor(request));
  }

  @Patch(':id')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyDto })
  @MediaErrors(validation, missing, { status: 409, description: 'DIFFICULTY_NAME_TAKEN' }, unavailable)
  update(@Param('id') id: string, @Body() input: DifficultyPatchDto, @Req() request: StaffRequest) {
    return this.service.updateTaxonomy('difficulty', id, input, actor(request));
  }

  @Post(':id/deactivate')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyDto })
  @MediaErrors(missing, unavailable)
  deactivate(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.setTaxonomyStatus('difficulty', id, 'inactive', actor(request));
  }

  @Post(':id/reactivate')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: TaxonomyDto })
  @MediaErrors(missing, unavailable)
  reactivate(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.setTaxonomyStatus('difficulty', id, 'active', actor(request));
  }
}

@ApiTags('Admin media')
@Controller('admin/media')
@RequirePermission('media.manage')
export class MediaController {
  constructor(
    private readonly service: MediaService,
    private readonly deletion: MediaDeletionService,
  ) {}

  @Get()
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: MediaListDto })
  @MediaErrors(validation, missing)
  list(@Query() query: MediaQueryDto) {
    return this.service.list(query);
  }

  @Get(':id')
  @ApiSecurity('staff-session')
  @ZodResponse({ status: HttpStatus.OK, type: MediaDetailDto })
  @MediaErrors(missing)
  detail(@Param('id') id: string) {
    return this.service.detail(id);
  }

  @Post()
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.CREATED, type: MediaDetailDto })
  @MediaErrors(validation, invalidReference, unavailable)
  create(@Body() input: MediaInputDto, @Req() request: StaffRequest) {
    const staff = actor(request);
    return this.service.create(input, staff, staff.staffId);
  }

  @Patch(':id')
  @MediaMutation()
  @ZodResponse({ status: HttpStatus.OK, type: MediaDetailDto })
  @MediaErrors(
    validation,
    missing,
    { status: 409, description: 'MEDIA_DELETED' },
    invalidReference,
    unavailable,
  )
  update(@Param('id') id: string, @Body() input: MediaPatchDto, @Req() request: StaffRequest) {
    return this.service.update(id, input, actor(request));
  }

  @Delete(':id')
  @SensitiveStaffAction()
  @ApiOperation({ security: [{ 'staff-session': [], 'csrf-token': [], 'reauth-token': [] }] })
  @ZodResponse({ status: HttpStatus.OK, type: MediaDetailDto })
  @ApiErrorResponses(
    validation,
    missing,
    unavailable,
    { status: 401, description: 'Staff session or reauthentication invalid' },
    { status: 403, description: 'Permission denied or CSRF token missing or invalid' },
    { status: 409, description: 'MEDIA_IN_USE or MEDIA_IN_FALLBACK_LIST' },
  )
  delete(
    @Param('id') id: string,
    @Req() request: StaffRequest,
    @Body() _body: MediaDeleteInputDto,
    @Query() query: Record<string, unknown>,
  ) {
    if (Object.keys(query).length) throw new AppError('VALIDATION_FAILED', 'Unexpected media query', 400);
    return this.deletion.delete(id, actor(request).staffId);
  }
}
