import type { ObjectId } from 'mongodb';

export type ContentStatus = 'active' | 'archived';
export type FaqStatus = 'draft' | 'published' | 'archived';
export type PolicyType = 'terms' | 'privacy' | 'refund' | 'health_disclaimer' | 'parental_consent';
export type PolicyStatus = 'draft' | 'published' | 'superseded';

export interface FaqCategory {
  _id: ObjectId;
  name: string;
  nameKey: string;
  order: number;
  status: ContentStatus;
  createdAt: Date;
  updatedAt: Date;
}

export interface Faq {
  _id: ObjectId;
  categoryId: ObjectId;
  question: string;
  answer: string;
  order: number;
  status: FaqStatus;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface PolicyDocument {
  _id: ObjectId;
  type: PolicyType;
  version: number;
  title: string;
  body: string;
  status: PolicyStatus;
  publishedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
}
