import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { cleanText } from '../../core/http/clean-text';

const text = (min: number, max: number, multiline = false) =>
  z
    .string()
    .overwrite((value) => cleanText(value, multiline))
    .min(min)
    .max(max);

const status = z.enum(['published', 'unpublished']);
const durationSeconds = z.number().int().nonnegative().optional();
const editable = z.strictObject({
  title: text(3, 150),
  description: text(0, 5000, true),
  categoryId: z.string(),
  durationSeconds,
});
const catalogueFilters = {
  categoryId: z.string().optional(),
  q: text(2, 100).optional(),
  cursor: z.string().min(1).max(160).optional(),
};

export class CreateFreeVideoDto extends createZodDto(editable.extend({ youtubeUrl: z.string() })) {}
export class LookupFreeVideoInputDto extends createZodDto(z.strictObject({ youtubeUrl: z.string() })) {}
export class LookupFreeVideoDto extends createZodDto(
  z.object({ youtubeVideoId: z.string(), title: z.string(), description: z.string(), durationSeconds }),
) {}
export class EditFreeVideoDto extends createZodDto(editable.partial()) {}
export class EmptyFreeVideoDto extends createZodDto(z.strictObject({}).default({})) {}
export class AdminFreeVideoQueryDto extends createZodDto(
  z.strictObject({
    ...catalogueFilters,
    status: status.optional(),
    limit: z.coerce.number().int().min(1).max(100).default(25),
  }),
) {}
export class StudentFreeVideoQueryDto extends createZodDto(
  z.strictObject({
    ...catalogueFilters,
    limit: z.coerce.number().int().min(1).max(50).default(20),
  }),
) {}

const basicVideo = z.object({
  id: z.string(),
  youtubeVideoId: z.string(),
  title: z.string(),
  durationSeconds,
});
const adminItem = basicVideo.extend({
  categoryId: z.string(),
  status,
  publishedAt: z.iso.datetime().optional(),
  createdAt: z.iso.datetime(),
  createdBy: z.string(),
  updatedAt: z.iso.datetime(),
  updatedBy: z.string(),
});
const category = z.object({ id: z.string(), name: z.string() });
const studentItem = basicVideo.extend({ category });

export class AdminFreeVideoDto extends createZodDto(adminItem.extend({ description: z.string() })) {}
export class AdminFreeVideoListDto extends createZodDto(
  z.object({ items: z.array(adminItem), nextCursor: z.string().optional() }),
) {}
export class StudentFreeVideoDto extends createZodDto(studentItem.extend({ description: z.string() })) {}
export class StudentFreeVideoListDto extends createZodDto(
  z.object({ items: z.array(studentItem), nextCursor: z.string().optional() }),
) {}
export class FreeVideoCategoriesDto extends createZodDto(z.array(category)) {}
