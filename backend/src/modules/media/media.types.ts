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
}

export interface MediaReferences {
  category: TaxonomyDocument;
  difficulty: TaxonomyDocument;
}
