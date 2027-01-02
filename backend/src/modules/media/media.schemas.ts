import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

function text(min: number, max: number, multiline = false) {
  return z
    .string()
    .overwrite((value) =>
      Array.from(value)
        .filter(
          (character) =>
            (multiline && (character === '\n' || character === '\t')) || !/\p{Cc}/u.test(character),
        )
        .join('')
        .trim(),
    )
    .min(min)
    .max(max);
}

export const processingStatus = z.enum(['awaiting_upload', 'uploading', 'processing', 'ready', 'failed']);
const taxonomyStatus = z.enum(['active', 'inactive']);
const order = z.number().int().nonnegative();
const categoryInput = z.strictObject({ name: text(2, 60), order });
const difficultyInput = z.strictObject({ name: text(2, 40), order });

export class VideoCategoryInputDto extends createZodDto(categoryInput) {}
export class VideoCategoryPatchDto extends createZodDto(categoryInput.partial()) {}
export class DifficultyInputDto extends createZodDto(difficultyInput) {}
export class DifficultyPatchDto extends createZodDto(difficultyInput.partial()) {}

const taxonomy = z.object({
  id: z.string(),
  name: z.string(),
  order,
  status: taxonomyStatus,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export class TaxonomyDto extends createZodDto(taxonomy) {}
export class TaxonomyListDto extends createZodDto(z.array(taxonomy)) {}

export const mediaInput = z.strictObject({
  title: text(3, 150),
  description: text(0, 5000, true),
  categoryId: z.string(),
  difficultyId: z.string(),
  instructorName: text(2, 100),
});
export class MediaInputDto extends createZodDto(mediaInput) {}
export class MediaPatchDto extends createZodDto(mediaInput.partial()) {}
export class MediaDeleteInputDto extends createZodDto(z.strictObject({}).default({})) {}

const mediaQuery = z.strictObject({
  categoryId: z.string().optional(),
  difficultyId: z.string().optional(),
  processingStatus: processingStatus.optional(),
  q: text(2, 100).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
  cursor: z.string().min(1).max(160).optional(),
  includeDeleted: z
    .enum(['true', 'false'])
    .default('false')
    .transform((value) => value === 'true'),
});
export class MediaQueryDto extends createZodDto(mediaQuery) {}
export type MediaQuery = z.output<typeof mediaQuery>;

const mediaOptionsQuery = z.strictObject({
  q: text(2, 100).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().min(1).max(160).optional(),
});
export class MediaOptionsQueryDto extends createZodDto(mediaOptionsQuery) {}
export type MediaOptionsQuery = z.output<typeof mediaOptionsQuery>;

const reference = z.object({ id: z.string(), name: z.string() });
const mediaItem = z.object({
  id: z.string(),
  title: z.string(),
  category: reference,
  difficulty: reference,
  instructorName: z.string(),
  processingStatus,
  durationSeconds: z.number().nonnegative().optional(),
  createdAt: z.iso.datetime(),
  deletedAt: z.iso.datetime().optional(),
  uploadFailureReason: z.enum(['invalid_file', 'size_mismatch']).optional(),
  thumbnailUrl: z.string().url().optional(),
});
export class MediaListDto extends createZodDto(
  z.object({
    items: z.array(mediaItem),
    nextCursor: z.string().optional(),
  }),
) {}
const mediaOption = z.object({
  id: z.string(),
  title: z.string(),
  category: reference,
  difficulty: reference,
  instructorName: z.string(),
  durationSeconds: z.number().nonnegative().optional(),
});
export class MediaOptionsDto extends createZodDto(
  z.object({ items: z.array(mediaOption), nextCursor: z.string().optional() }),
) {}
export class MediaDetailDto extends createZodDto(
  mediaItem.extend({
    description: z.string(),
    updatedAt: z.iso.datetime(),
    createdBy: z.string(),
    archivedAt: z.iso.datetime().optional(),
  }),
) {}

const uploadStart = z.strictObject({
  fileName: z.string().min(1).max(200),
  sizeBytes: z.number().int(),
  contentType: z.string(),
});
export class MediaUploadStartDto extends createZodDto(uploadStart) {}
export class MediaPartUrlsDto extends createZodDto(
  z.strictObject({ partNumbers: z.array(z.number().int()).min(1).max(20) }),
) {}
export class MediaCompleteDto extends createZodDto(
  z.strictObject({ parts: z.array(z.strictObject({ partNumber: z.number().int(), etag: z.string() })) }),
) {}
export class MediaUploadSessionDto extends createZodDto(
  z.object({
    id: z.string(),
    partSize: z.number(),
    partCount: z.number(),
    expiresAt: z.iso.datetime(),
    uploadedParts: z
      .array(z.object({ partNumber: z.number(), etag: z.string(), size: z.number() }))
      .optional(),
  }),
) {}
export class MediaPartUrlsResponseDto extends createZodDto(
  z.object({
    parts: z.array(z.object({ partNumber: z.number(), url: z.string().url(), expiresAt: z.iso.datetime() })),
  }),
) {}
export class MediaThumbnailStartDto extends createZodDto(
  z.strictObject({ contentType: z.string(), sizeBytes: z.number().int() }),
) {}
export class MediaThumbnailResponseDto extends createZodDto(
  z.object({ url: z.string().url(), expiresAt: z.iso.datetime() }),
) {}
