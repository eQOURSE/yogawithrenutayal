import { Controller, Get, HttpStatus, Query } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { createZodDto, ZodResponse } from 'nestjs-zod';
import { z } from 'zod';
import { RequirePermission } from '../access/access.decorators';
import { ApiErrorResponses } from '../../core/errors/error-response';
import { AppError } from '../../core/errors/app-error';
import { AuditRepository } from './audit.repository';

export const QuerySchema = z.object({
  action: z.string().optional(),
  actorStaffId: z.string().optional(),
  targetType: z.string().optional(),
  targetId: z.string().optional(),
  from: z.iso.datetime().optional(),
  to: z.iso.datetime().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.string().optional(),
});
const ItemSchema = z.object({
  id: z.string(),
  seq: z.number(),
  at: z.iso.datetime(),
  actor: z.object({ type: z.string(), staffId: z.string().optional() }),
  action: z.string(),
  target: z.object({ type: z.string(), id: z.string() }),
  reason: z.string().optional(),
  metadata: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
  hash: z.string(),
  prevHash: z.string(),
});
const ResponseSchema = z.object({ items: z.array(ItemSchema), nextCursor: z.string().optional() });
class AuditResponseDto extends createZodDto(ResponseSchema) {}

@Controller('admin/audit-events')
@RequirePermission('audit.read')
export class AuditController {
  constructor(private readonly repository: AuditRepository) {}
  @Get()
  @ZodResponse({ status: HttpStatus.OK, type: AuditResponseDto })
  @ApiErrorResponses(
    { status: 400, description: 'Invalid query' },
    { status: 401, description: 'Staff session is invalid' },
    { status: 403, description: 'Permission denied' },
  )
  async list(@Query() query: z.infer<typeof QuerySchema>) {
    const parsedQuery = QuerySchema.safeParse(query);
    if (!parsedQuery.success)
      throw new AppError('VALIDATION_FAILED', 'Invalid query', HttpStatus.BAD_REQUEST);
    query = parsedQuery.data;
    const filter: Record<string, unknown> = {};
    if (query.action) filter.action = query.action;
    if (query.targetType) filter['target.type'] = query.targetType;
    if (query.targetId) filter['target.id'] = query.targetId;
    if (query.actorStaffId) {
      if (!ObjectId.isValid(query.actorStaffId))
        throw new AppError('VALIDATION_FAILED', 'Invalid query', HttpStatus.BAD_REQUEST);
      filter['actor.staffId'] = new ObjectId(query.actorStaffId);
    }
    if (query.from || query.to) {
      filter.at = {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lte: new Date(query.to) } : {}),
      };
    }
    const cursor = query.cursor ? Number(query.cursor) : undefined;
    if (query.cursor && (!Number.isSafeInteger(cursor) || cursor! <= 0))
      throw new AppError('VALIDATION_FAILED', 'Invalid query', HttpStatus.BAD_REQUEST);
    const rows = await this.repository.page(filter, query.limit, cursor);
    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit).map(({ _id, ...row }) => ({
      ...row,
      id: String(_id),
      at: (row.at as Date).toISOString(),
      actor: {
        ...((row.actor as Record<string, unknown>) ?? {}),
        ...((row.actor as { staffId?: ObjectId }).staffId instanceof ObjectId
          ? { staffId: (row.actor as { staffId: ObjectId }).staffId.toHexString() }
          : {}),
      },
    })) as Array<z.infer<typeof ItemSchema>>;
    return {
      items,
      ...(hasMore && items.length ? { nextCursor: String(items[items.length - 1]!.seq) } : {}),
    };
  }
}
