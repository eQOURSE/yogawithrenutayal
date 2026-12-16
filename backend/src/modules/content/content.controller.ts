import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import type { Request } from 'express';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { RateLimit, RateLimitGuard } from '../../core/http/rate-limit/rate-limit';
import { PublicRoute, RequirePermission, SensitiveStaffAction } from '../access/access.decorators';
import type { StaffPrincipal } from '../staff/staff.types';
import { ContentService, POLICY_TYPES } from './content.service';

const FaqCategorySchema = z.object({
  id: z.string(),
  name: z.string(),
  order: z.number(),
  status: z.enum(['active', 'archived']),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
const FaqSchema = z.object({
  id: z.string(),
  categoryId: z.string(),
  question: z.string(),
  answer: z.string(),
  order: z.number(),
  status: z.enum(['draft', 'published', 'archived']),
  publishedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
const PolicyMetadataSchema = z.object({
  type: z.enum(POLICY_TYPES),
  version: z.number().int().positive(),
  title: z.string(),
  status: z.enum(['draft', 'published', 'superseded']),
  publishedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
const PublicPolicySchema = z.object({
  type: z.enum(POLICY_TYPES),
  version: z.number().int().positive(),
  title: z.string(),
  body: z.string(),
  publishedAt: z.iso.datetime(),
});
const FaqsResponseSchema = z.object({
  categories: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      faqs: z.array(z.object({ id: z.string(), question: z.string(), answer: z.string() })),
    }),
  ),
});
const CurrentPoliciesResponseSchema = z.object({
  items: z.array(
    z.object({
      type: z.enum(POLICY_TYPES),
      version: z.number().int().positive(),
      title: z.string(),
      publishedAt: z.iso.datetime(),
    }),
  ),
});
class CategoryListResponseDto extends createZodDto(z.array(FaqCategorySchema)) {}
class FaqListResponseDto extends createZodDto(z.array(FaqSchema)) {}
class PolicyListResponseDto extends createZodDto(z.array(PolicyMetadataSchema)) {}
class PolicyResponseDto extends createZodDto(PublicPolicySchema) {}
class FaqsResponseDto extends createZodDto(FaqsResponseSchema) {}
class CurrentPoliciesResponseDto extends createZodDto(CurrentPoliciesResponseSchema) {}
class CategoryResponseDto extends createZodDto(FaqCategorySchema) {}
class FaqResponseDto extends createZodDto(FaqSchema) {}
class CategoryInputDto extends createZodDto(
  z.object({ name: z.string().min(2).max(60), order: z.number().int().nonnegative() }),
) {}
class CategoryUpdateDto extends createZodDto(
  z.object({ name: z.string().min(2).max(60).optional(), order: z.number().int().nonnegative().optional() }),
) {}
class FaqInputDto extends createZodDto(
  z.object({
    categoryId: z.string(),
    question: z.string().min(5).max(300),
    answer: z.string().min(1).max(5000),
    order: z.number().int().nonnegative(),
  }),
) {}
class FaqUpdateDto extends createZodDto(
  z.object({
    categoryId: z.string().optional(),
    question: z.string().min(5).max(300).optional(),
    answer: z.string().min(1).max(5000).optional(),
    order: z.number().int().nonnegative().optional(),
  }),
) {}
class DraftInputDto extends createZodDto(
  z.object({
    fromCurrent: z.boolean(),
    title: z.string().min(2).max(120).optional(),
    body: z.string().max(100000).optional(),
  }),
) {}
class DraftUpdateDto extends createZodDto(
  z.object({ title: z.string().min(2).max(120).optional(), body: z.string().max(100000).optional() }),
) {}
class DraftResponseDto extends createZodDto(PolicyMetadataSchema.extend({ body: z.string() })) {}
class DiscardResponseDto extends createZodDto(z.object({ discarded: z.boolean() })) {}

type StaffRequest = Request & { staff?: StaffPrincipal };

@ApiTags('Content')
@Controller()
export class PublicContentController {
  constructor(private readonly service: ContentService) {}

  @Get('faqs')
  @PublicRoute()
  @Header('Cache-Control', 'public, max-age=300')
  @RateLimit({ name: 'content-public', limit: 60, windowSeconds: 60 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.OK, type: FaqsResponseDto })
  @ApiErrorResponses({ status: 429, description: 'Rate limited' })
  faqs() {
    return this.service.publicFaqs();
  }

  @Get('policies/current')
  @PublicRoute()
  @Header('Cache-Control', 'public, max-age=300')
  @RateLimit({ name: 'content-public', limit: 60, windowSeconds: 60 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.OK, type: CurrentPoliciesResponseDto })
  @ApiErrorResponses({ status: 429, description: 'Rate limited' })
  currentPolicies() {
    return this.service.currentPolicies();
  }

  @Get('policies/:type/current')
  @PublicRoute()
  @Header('Cache-Control', 'public, max-age=300')
  @RateLimit({ name: 'content-public', limit: 60, windowSeconds: 60 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.OK, type: PolicyResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid policy type' },
    { status: 404, description: 'Policy not found' },
    { status: 429, description: 'Rate limited' },
  )
  currentPolicy(@Param('type') type: string) {
    return this.service.currentPolicy(type);
  }

  @Get('policies/:type/versions/:version')
  @PublicRoute()
  @Header('Cache-Control', 'public, max-age=300')
  @RateLimit({ name: 'content-public', limit: 60, windowSeconds: 60 })
  @UseGuards(RateLimitGuard)
  @ZodResponse({ status: HttpStatus.OK, type: PolicyResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid policy version' },
    { status: 404, description: 'Policy not found' },
    { status: 429, description: 'Rate limited' },
  )
  policyVersion(@Param('type') type: string, @Param('version') version: string) {
    return this.service.publicPolicyVersion(type, version);
  }
}

@ApiTags('Admin content')
@Controller('admin/faq-categories')
@RequirePermission('content.manage')
export class FaqCategoryController {
  constructor(private readonly service: ContentService) {}

  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: CategoryListResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
  )
  list() {
    return this.service.listCategories();
  }

  @Post()
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: CategoryResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 409, description: 'Category name conflict' },
  )
  create(@Body() body: CategoryInputDto, @Req() request: StaffRequest) {
    return this.service.createCategory(body, request.staff!);
  }

  @Patch(':id')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: CategoryResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Category not found' },
  )
  update(@Param('id') id: string, @Body() body: CategoryUpdateDto, @Req() request: StaffRequest) {
    return this.service.updateCategory(id, body, request.staff!);
  }

  @Post(':id/archive')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: CategoryResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Category not found' },
  )
  archive(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.archiveCategory(id, request.staff!);
  }

  @Post(':id/restore')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: CategoryResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Category not found' },
  )
  restore(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.restoreCategory(id, request.staff!);
  }
}

@ApiTags('Admin FAQs')
@Controller('admin/faqs')
@RequirePermission('content.manage')
export class FaqController {
  constructor(private readonly service: ContentService) {}

  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: FaqListResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
  )
  list(
    @Query('categoryId') categoryId?: string,
    @Query('status') status?: 'draft' | 'published' | 'archived',
  ) {
    return this.service.listFaqs(categoryId, status);
  }

  @Post()
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: FaqResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 422, description: 'Category not found' },
  )
  create(@Body() body: FaqInputDto, @Req() request: StaffRequest) {
    return this.service.createFaq(body, request.staff!);
  }

  @Patch(':id')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: FaqResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'FAQ not found' },
  )
  update(@Param('id') id: string, @Body() body: FaqUpdateDto, @Req() request: StaffRequest) {
    return this.service.updateFaq(id, body, request.staff!);
  }

  @Post(':id/publish')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: FaqResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 422, description: 'Category not found' },
  )
  publish(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.publishFaq(id, request.staff!);
  }

  @Post(':id/unpublish')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: FaqResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
  )
  unpublish(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.unpublishFaq(id, request.staff!);
  }

  @Post(':id/archive')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: FaqResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
  )
  archive(@Param('id') id: string, @Req() request: StaffRequest) {
    return this.service.archiveFaq(id, request.staff!);
  }
}

@ApiTags('Admin policies')
@Controller('admin/policies')
@RequirePermission('content.manage')
export class PolicyController {
  constructor(private readonly service: ContentService) {}

  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: PolicyListResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
  )
  list() {
    return this.service.listPolicies();
  }

  @Get(':type/versions/:version')
  @ZodResponse({ status: HttpStatus.OK, type: DraftResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid policy type or version' },
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Policy not found' },
  )
  version(@Param('type') type: string, @Param('version') version: string) {
    return this.service.policyVersion(type, version);
  }

  @Post(':type/drafts')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.CREATED, type: DraftResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 409, description: 'Draft already exists' },
  )
  createDraft(@Param('type') type: string, @Body() body: DraftInputDto, @Req() request: StaffRequest) {
    return this.service.createDraft(type, body, request.staff!);
  }

  @Patch(':type/drafts')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: DraftResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Draft not found' },
  )
  updateDraft(@Param('type') type: string, @Body() body: DraftUpdateDto, @Req() request: StaffRequest) {
    return this.service.updateDraft(type, body, request.staff!);
  }

  @Delete(':type/drafts')
  @HttpCode(HttpStatus.OK)
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: DiscardResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
  )
  discardDraft(@Param('type') type: string, @Req() request: StaffRequest) {
    return this.service.discardDraft(type, request.staff!);
  }

  @Post(':type/drafts/publish')
  @SensitiveStaffAction()
  @ZodResponse({ status: HttpStatus.OK, type: DraftResponseDto })
  @ApiErrorResponses(
    { status: 401, description: 'Re-authentication required' },
    { status: 403, description: 'Permission denied' },
    { status: 404, description: 'Draft not found' },
  )
  publishDraft(@Param('type') type: string, @Req() request: StaffRequest) {
    return this.service.publishDraft(type, request.staff!);
  }
}
