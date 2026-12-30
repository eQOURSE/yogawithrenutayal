import type { ObjectId } from 'mongodb';
import type { z } from 'zod';
import type { processingStatus } from './media.schemas';

export const taxonomyCollections = {
  video_category: 'video_categories',
  difficulty: 'difficulty_levels',
} as const;
export type Taxonomy = keyof typeof taxonomyCollections;
export type TaxonomyStatus = 'active' | 'inactive';
export type TaxonomyInput = { name: string; order: number };

export interface TaxonomyDocument extends TaxonomyInput {
  _id: ObjectId;
  nameKey: string;
  status: TaxonomyStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface MediaFields {
  title: string;
  description: string;
  categoryId: ObjectId;
  difficultyId: ObjectId;
  instructorName: string;
}

export interface MediaAsset extends MediaFields {
  _id: ObjectId;
  processingStatus: z.infer<typeof processingStatus>;
  durationSeconds?: number;
  archivedAt?: Date;
  deletedAt?: Date;
  deletedBy?: ObjectId;
  createdAt: Date;
  updatedAt: Date;
  createdBy: ObjectId;
  sourceKey?: string;
  sourceSizeBytes?: number;
  uploadFailureReason?: 'invalid_file' | 'size_mismatch';
  thumbnailKey?: string;
  pendingThumbnailKey?: string;
}

export type MediaUploadStatus = 'active' | 'completed' | 'aborted' | 'expired';
export interface MediaUpload {
  _id: ObjectId;
  mediaId: ObjectId;
  kind: 'source';
  storageKey: string;
  uploadId: string;
  fileName: string;
  sizeBytes: number;
  partSize: number;
  partCount: number;
  status: MediaUploadStatus;
  createdAt: Date;
  createdBy: ObjectId;
  expiresAt: Date;
  completedAt?: Date;
}

export interface MediaReferences {
  category: TaxonomyDocument;
  difficulty: TaxonomyDocument;
}
