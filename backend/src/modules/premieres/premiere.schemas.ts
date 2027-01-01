import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { processingStatus } from '../media/media.schemas';

export const ADMIN_RANGE_DAYS = 92;
export const ADVANCE_DAYS = 365;
export const MAX_BULK_DAYS = 100;
export const MAX_FALLBACK_MEDIA = 200;

const istDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const mediaId = z.string();
const ids = z
  .array(mediaId)
  .max(MAX_FALLBACK_MEDIA)
  .refine(
    (values) => new Set(values.map((id) => id.toLowerCase())).size === values.length,
    'Duplicate media ids',
  );
const scheduleInput = z.strictObject({ istDay, mediaId });
const range = z.strictObject({
  from: istDay.optional(),
  to: istDay.optional(),
  includeCancelled: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export class PremiereRangeDto extends createZodDto(range) {}
export class SchedulePremiereDto extends createZodDto(scheduleInput) {}
export class BulkPremiereDto extends createZodDto(
  z.strictObject({
    items: z
      .array(scheduleInput)
      .min(1)
      .max(MAX_BULK_DAYS)
      .refine(
        (items) => new Set(items.map((item) => item.istDay)).size === items.length,
        'Duplicate IST days',
      ),
  }),
) {}
export class ReplacePremiereDto extends createZodDto(z.strictObject({ mediaId })) {}
export class FallbackInputDto extends createZodDto(z.strictObject({ mediaIds: ids })) {}
export class EmptyPremiereInputDto extends createZodDto(z.strictObject({}).default({})) {}

const fallbackMedia = z.object({ id: mediaId, title: z.string(), processingStatus });
const adminDay = z.object({
  istDay,
  status: z.enum(['scheduled', 'cancelled']),
  media: fallbackMedia.extend({ deleted: z.boolean() }),
});
export class PremiereDayDto extends createZodDto(adminDay) {}
export class PremiereDaysDto extends createZodDto(z.array(adminDay)) {}
export class FallbackListDto extends createZodDto(
  z.object({
    items: z.array(fallbackMedia),
    todayPick: z.object({ istDay, media: fallbackMedia }).optional(),
  }),
) {}
export class TodayPremiereDto extends createZodDto(
  z.object({
    istDay,
    revision: z.number().int().nonnegative(),
    source: z.enum(['scheduled', 'fallback']),
    endsAt: z.iso.datetime(),
    media: z.object({
      id: mediaId,
      title: z.string(),
      description: z.string(),
      category: z.object({ name: z.string() }),
      difficulty: z.object({ name: z.string() }),
      instructorName: z.string(),
      durationSeconds: z.number().nonnegative().optional(),
    }),
  }),
) {}
