import type { ObjectId } from 'mongodb';
import type { AuditRecordInput } from '../audit/audit.service';

export interface FreeVideoFields {
  title: string;
  description: string;
  categoryId: ObjectId;
  durationSeconds?: number;
}

export interface FreeVideo extends FreeVideoFields {
  _id: ObjectId;
  youtubeVideoId: string;
  status: 'published' | 'unpublished';
  publishedAt?: Date;
  createdAt: Date;
  createdBy: ObjectId;
  updatedAt: Date;
  updatedBy: ObjectId;
}

export interface FreeVideoActor {
  staffId: ObjectId;
  audit: AuditRecordInput['actor'];
}
