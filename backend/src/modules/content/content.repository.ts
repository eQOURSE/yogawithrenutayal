import { Inject, Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession } from 'mongodb';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import type { Faq, FaqCategory, PolicyDocument, PolicyType } from './content.types';

@Injectable()
export class ContentRepository {
  private readonly categories;
  private readonly faqs;
  private readonly policies;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.categories = db.collection<FaqCategory>('faq_categories');
    this.faqs = db.collection<Faq>('faqs');
    this.policies = db.collection<PolicyDocument>('policy_documents');
  }

  listCategories(status?: FaqCategory['status'], session?: ClientSession) {
    return this.categories
      .find(status ? { status } : {}, { session })
      .sort({ order: 1, createdAt: 1 })
      .toArray();
  }

  findCategory(id: ObjectId, session?: ClientSession) {
    return this.categories.findOne({ _id: id }, { session });
  }

  findCategoryByNameKey(nameKey: string, session?: ClientSession) {
    return this.categories.findOne({ nameKey }, { session });
  }

  insertCategory(category: Omit<FaqCategory, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document = { ...category, _id: category._id ?? new ObjectId() };
    return this.categories.insertOne(document, { session }).then(() => document);
  }

  updateCategory(id: ObjectId, update: Partial<FaqCategory>, session?: ClientSession) {
    return this.categories.updateOne({ _id: id }, { $set: update }, { session });
  }

  listFaqs(filter: Record<string, unknown>, session?: ClientSession) {
    return this.faqs.find(filter, { session }).sort({ order: 1, createdAt: 1 }).toArray();
  }

  findFaq(id: ObjectId, session?: ClientSession) {
    return this.faqs.findOne({ _id: id }, { session });
  }

  insertFaq(faq: Omit<Faq, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document = { ...faq, _id: faq._id ?? new ObjectId() };
    return this.faqs.insertOne(document, { session }).then(() => document);
  }

  updateFaq(id: ObjectId, update: Partial<Faq>, session?: ClientSession) {
    return this.faqs.updateOne({ _id: id }, { $set: update }, { session });
  }

  listPolicies(session?: ClientSession) {
    return this.policies.find({}, { session }).sort({ type: 1, version: 1 }).toArray();
  }

  findPolicy(type: PolicyType, version: number, session?: ClientSession) {
    return this.policies.findOne({ type, version }, { session });
  }

  findCurrentPolicy(type: PolicyType, session?: ClientSession) {
    return this.policies.findOne({ type, status: 'published' }, { session });
  }

  findDraft(type: PolicyType, session?: ClientSession) {
    return this.policies.findOne({ type, status: 'draft' }, { session });
  }

  findMaxVersion(type: PolicyType, session?: ClientSession) {
    return this.policies.find({ type }, { session }).sort({ version: -1 }).limit(1).next();
  }

  insertPolicy(policy: Omit<PolicyDocument, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document = { ...policy, _id: policy._id ?? new ObjectId() };
    return this.policies.insertOne(document, { session }).then(() => document);
  }

  async updateDraftText(
    id: ObjectId,
    text: { title: string; body: string },
    now: Date,
    session?: ClientSession,
  ) {
    const result = await this.policies.updateOne(
      { _id: id, status: 'draft' },
      { $set: { title: text.title, body: text.body, updatedAt: now } },
      { session },
    );
    return result.matchedCount === 1;
  }

  async supersedePublished(id: ObjectId, now: Date, session?: ClientSession) {
    const result = await this.policies.updateOne(
      { _id: id, status: 'published' },
      { $set: { status: 'superseded', updatedAt: now } },
      { session },
    );
    return result.matchedCount === 1;
  }

  async publishDraft(id: ObjectId, now: Date, session?: ClientSession) {
    const result = await this.policies.updateOne(
      { _id: id, status: 'draft' },
      { $set: { status: 'published', publishedAt: now, updatedAt: now } },
      { session },
    );
    return result.matchedCount === 1;
  }

  async deleteDraft(id: ObjectId, session?: ClientSession) {
    const result = await this.policies.deleteOne({ _id: id, status: 'draft' }, { session });
    return result.deletedCount === 1;
  }

  async publicFaqs() {
    const categories = await this.listCategories('active');
    const result: Array<{
      id: string;
      name: string;
      faqs: Array<{ id: string; question: string; answer: string }>;
    }> = [];
    for (const category of categories) {
      const faqs = await this.listFaqs({ categoryId: category._id, status: 'published' });
      if (faqs.length)
        result.push({
          id: category._id.toHexString(),
          name: category.name,
          faqs: faqs.map((faq) => ({
            id: faq._id.toHexString(),
            question: faq.question,
            answer: faq.answer,
          })),
        });
    }
    return { categories: result };
  }
}
