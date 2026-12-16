import { HttpStatus, Injectable } from '@nestjs/common';
import { ObjectId, MongoServerError } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AuditService } from '../audit/audit.service';
import type { StaffPrincipal } from '../staff/staff.types';
import { ContentRepository } from './content.repository';
import type { Faq, FaqCategory, FaqStatus, PolicyDocument } from './content.types';

export const POLICY_TYPES = ['terms', 'privacy', 'refund', 'health_disclaimer', 'parental_consent'] as const;
export type ContentPolicyType = (typeof POLICY_TYPES)[number];

function isPolicyType(value: string): value is ContentPolicyType {
  return (POLICY_TYPES as readonly string[]).includes(value);
}

function cleanText(value: string): string {
  return [...value]
    .filter((character) => {
      const code = character.charCodeAt(0);
      return !(
        (code >= 0 && code <= 8) ||
        code === 11 ||
        code === 12 ||
        (code >= 14 && code <= 31) ||
        code === 127
      );
    })
    .join('');
}

function objectId(value: string, message: string): ObjectId {
  if (!/^[0-9a-fA-F]{24}$/.test(value)) throw new AppError('NOT_FOUND', message, HttpStatus.NOT_FOUND);
  return new ObjectId(value);
}

function duplicateError(error: unknown, code: string, message: string): never {
  if (error instanceof MongoServerError && error.code === 11000)
    throw new AppError(code, message, HttpStatus.CONFLICT);
  throw error;
}

@Injectable()
export class ContentService {
  constructor(
    private readonly repository: ContentRepository,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
  ) {}

  publicFaqs() {
    return this.repository.publicFaqs();
  }

  async currentPolicies() {
    const policies = await this.repository.listPolicies();
    return {
      items: policies
        .filter((policy) => policy.status === 'published')
        .map((policy) => ({
          type: policy.type,
          version: policy.version,
          title: policy.title,
          publishedAt: policy.publishedAt!.toISOString(),
        })),
    };
  }

  async currentPolicy(typeValue: string) {
    // TODO(Phase0): policy re-acceptance
    const type = this.policyType(typeValue);
    const policy = await this.repository.findCurrentPolicy(type);
    if (!policy) throw new AppError('POLICY_NOT_FOUND', 'Policy not found', HttpStatus.NOT_FOUND);
    return this.publicPolicy(policy);
  }

  async publicPolicyVersion(typeValue: string, versionValue: string) {
    const type = this.policyType(typeValue);
    const version = this.version(versionValue);
    const policy = await this.repository.findPolicy(type, version);
    if (!policy || policy.status === 'draft')
      throw new AppError('POLICY_NOT_FOUND', 'Policy not found', HttpStatus.NOT_FOUND);
    return this.publicPolicy(policy);
  }

  listCategories() {
    return this.repository
      .listCategories()
      .then((categories) => categories.map((category) => this.category(category)));
  }

  async createCategory(input: { name: string; order: number }, principal: StaffPrincipal) {
    const name = cleanText(input.name).trim();
    this.categoryInput(name, input.order);
    const now = this.clock.now();
    try {
      const category = await this.transaction.run(async (session) => {
        const existing = await this.repository.findCategoryByNameKey(name.toLowerCase(), session);
        if (existing)
          throw new AppError('CATEGORY_NAME_TAKEN', 'Category name is already taken', HttpStatus.CONFLICT);
        const created = await this.repository.insertCategory(
          {
            name,
            nameKey: name.toLowerCase(),
            order: input.order,
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
          session,
        );
        await this.audit.record(
          {
            action: 'faq_category.create',
            actor: this.actor(principal),
            target: { type: 'faq_category', id: created._id.toHexString() },
            metadata: { changedFields: 'name,order,status' },
          },
          session,
        );
        return created;
      });
      return this.category(category);
    } catch (error) {
      return duplicateError(error, 'CATEGORY_NAME_TAKEN', 'Category name is already taken');
    }
  }

  async updateCategory(idValue: string, input: { name?: string; order?: number }, principal: StaffPrincipal) {
    const id = objectId(idValue, 'Category not found');
    const inputName = input.name === undefined ? undefined : cleanText(input.name).trim();
    const changedFields = Object.keys(input).filter(
      (field) => input[field as keyof typeof input] !== undefined,
    );
    try {
      const result = await this.transaction.run(async (session) => {
        const category = await this.repository.findCategory(id, session);
        if (!category) throw new AppError('NOT_FOUND', 'Category not found', HttpStatus.NOT_FOUND);
        const name = inputName ?? category.name;
        const order = input.order ?? category.order;
        this.categoryInput(name, order);
        if (!changedFields.length || (name === category.name && order === category.order))
          return { category, noop: true };
        const duplicate = await this.repository.findCategoryByNameKey(name.toLowerCase(), session);
        if (duplicate && !duplicate._id.equals(id))
          throw new AppError('CATEGORY_NAME_TAKEN', 'Category name is already taken', HttpStatus.CONFLICT);
        const update = await this.repository.updateCategory(
          id,
          { name, nameKey: name.toLowerCase(), order, updatedAt: this.clock.now() },
          session,
        );
        if (update.matchedCount !== 1)
          throw new AppError('INVALID_STATE', 'Category changed before update', HttpStatus.CONFLICT);
        await this.audit.record(
          {
            action: 'faq_category.update',
            actor: this.actor(principal),
            target: { type: 'faq_category', id: id.toHexString() },
            metadata: { changedFields: changedFields.join(',') },
          },
          session,
        );
        const updated = await this.repository.findCategory(id, session);
        if (!updated) throw new AppError('NOT_FOUND', 'Category not found', HttpStatus.NOT_FOUND);
        return { category: updated, noop: false };
      });
      return this.category(result.category);
    } catch (error) {
      return duplicateError(error, 'CATEGORY_NAME_TAKEN', 'Category name is already taken');
    }
  }

  archiveCategory(idValue: string, principal: StaffPrincipal) {
    return this.setCategoryStatus(idValue, 'archived', principal);
  }

  restoreCategory(idValue: string, principal: StaffPrincipal) {
    return this.setCategoryStatus(idValue, 'active', principal);
  }

  async listFaqs(categoryIdValue?: string, status?: FaqStatus) {
    const filter: Record<string, unknown> = {};
    if (categoryIdValue) filter.categoryId = objectId(categoryIdValue, 'Category not found');
    if (status) filter.status = status;
    const faqs = await this.repository.listFaqs(filter);
    return faqs.map((faq) => this.faq(faq));
  }

  async createFaq(
    input: { categoryId: string; question: string; answer: string; order: number },
    principal: StaffPrincipal,
  ) {
    const categoryId = objectId(input.categoryId, 'Category not found');
    const question = cleanText(input.question).trim();
    const answer = cleanText(input.answer);
    this.faqInput(question, answer, input.order);
    const now = this.clock.now();
    const faq = await this.transaction.run(async (session) => {
      const category = await this.repository.findCategory(categoryId, session);
      if (!category || category.status !== 'active')
        throw new AppError('CATEGORY_NOT_FOUND', 'Category not found', HttpStatus.UNPROCESSABLE_ENTITY);
      const created = await this.repository.insertFaq(
        { categoryId, question, answer, order: input.order, status: 'draft', createdAt: now, updatedAt: now },
        session,
      );
      await this.audit.record(
        {
          action: 'faq.create',
          actor: this.actor(principal),
          target: { type: 'faq', id: created._id.toHexString() },
          metadata: {
            categoryId: categoryId.toHexString(),
            changedFields: 'categoryId,question,answer,order,status',
          },
        },
        session,
      );
      return created;
    });
    return this.faq(faq);
  }

  async updateFaq(
    idValue: string,
    input: { categoryId?: string; question?: string; answer?: string; order?: number },
    principal: StaffPrincipal,
  ) {
    const id = objectId(idValue, 'FAQ not found');
    const changedFields = Object.keys(input);
    const updated = await this.transaction.run(async (session) => {
      const faq = await this.repository.findFaq(id, session);
      if (!faq) throw new AppError('NOT_FOUND', 'FAQ not found', HttpStatus.NOT_FOUND);
      const categoryId = input.categoryId ? objectId(input.categoryId, 'Category not found') : faq.categoryId;
      const question = input.question === undefined ? faq.question : cleanText(input.question).trim();
      const answer = input.answer === undefined ? faq.answer : cleanText(input.answer);
      const order = input.order ?? faq.order;
      this.faqInput(question, answer, order);
      if (
        !changedFields.length ||
        (categoryId.equals(faq.categoryId) &&
          question === faq.question &&
          answer === faq.answer &&
          order === faq.order)
      )
        return faq;
      const category = await this.repository.findCategory(categoryId, session);
      if (!category || category.status !== 'active')
        throw new AppError('CATEGORY_NOT_FOUND', 'Category not found', HttpStatus.UNPROCESSABLE_ENTITY);
      const update = await this.repository.updateFaq(
        id,
        { categoryId, question, answer, order, updatedAt: this.clock.now() },
        session,
      );
      if (update.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'FAQ changed before update', HttpStatus.CONFLICT);
      await this.audit.record(
        {
          action: 'faq.update',
          actor: this.actor(principal),
          target: { type: 'faq', id: id.toHexString() },
          metadata: { categoryId: categoryId.toHexString(), changedFields: changedFields.join(',') },
        },
        session,
      );
      const result = await this.repository.findFaq(id, session);
      if (!result) throw new AppError('NOT_FOUND', 'FAQ not found', HttpStatus.NOT_FOUND);
      return result;
    });
    return this.faq(updated);
  }

  publishFaq(idValue: string, principal: StaffPrincipal) {
    return this.setFaqStatus(idValue, 'published', principal);
  }

  unpublishFaq(idValue: string, principal: StaffPrincipal) {
    return this.setFaqStatus(idValue, 'draft', principal);
  }

  archiveFaq(idValue: string, principal: StaffPrincipal) {
    return this.setFaqStatus(idValue, 'archived', principal);
  }

  listPolicies() {
    return this.repository
      .listPolicies()
      .then((policies) => policies.map((policy) => this.policyMetadata(policy)));
  }

  async policyVersion(typeValue: string, versionValue: string) {
    const policy = await this.repository.findPolicy(this.policyType(typeValue), this.version(versionValue));
    if (!policy) throw new AppError('POLICY_NOT_FOUND', 'Policy not found', HttpStatus.NOT_FOUND);
    return this.policyAdmin(policy);
  }

  async createDraft(
    typeValue: string,
    input: { fromCurrent: boolean; title?: string; body?: string },
    principal: StaffPrincipal,
  ) {
    const type = this.policyType(typeValue);
    try {
      const policy = await this.transaction.run(async (session) => {
        if (await this.repository.findDraft(type, session))
          throw new AppError('POLICY_DRAFT_EXISTS', 'A draft already exists', HttpStatus.CONFLICT);
        const current = input.fromCurrent
          ? await this.repository.findCurrentPolicy(type, session)
          : undefined;
        const max = await this.repository.findMaxVersion(type, session);
        const now = this.clock.now();
        const created = await this.repository.insertPolicy(
          {
            type,
            version: (max?.version ?? 0) + 1,
            title: cleanText(input.title ?? current?.title ?? this.defaultTitle(type)).trim(),
            body: cleanText(input.body ?? current?.body ?? ''),
            status: 'draft',
            createdAt: now,
            updatedAt: now,
          },
          session,
        );
        await this.audit.record(
          {
            action: 'policy.draft_create',
            actor: this.actor(principal),
            target: { type: 'policy', id: created._id.toHexString() },
            metadata: { type, version: created.version, fromCurrent: input.fromCurrent },
          },
          session,
        );
        return created;
      });
      return this.policyAdmin(policy);
    } catch (error) {
      return duplicateError(error, 'POLICY_DRAFT_EXISTS', 'A draft already exists');
    }
  }

  async updateDraft(typeValue: string, input: { title?: string; body?: string }, principal: StaffPrincipal) {
    const type = this.policyType(typeValue);
    const changedFields = Object.keys(input);
    const updated = await this.transaction.run(async (session) => {
      const draft = await this.repository.findDraft(type, session);
      if (!draft) throw new AppError('POLICY_NOT_FOUND', 'Policy draft not found', HttpStatus.NOT_FOUND);
      const title = input.title === undefined ? draft.title : cleanText(input.title).trim();
      const body = input.body === undefined ? draft.body : cleanText(input.body);
      this.policyInput(title, body, true);
      if (!changedFields.length || (title === draft.title && body === draft.body)) return draft;
      const changed = await this.repository.updateDraftText(
        draft._id,
        { title, body },
        this.clock.now(),
        session,
      );
      if (!changed)
        throw new AppError('INVALID_STATE', 'Policy draft changed before update', HttpStatus.CONFLICT);
      await this.audit.record(
        {
          action: 'policy.draft_update',
          actor: this.actor(principal),
          target: { type: 'policy', id: draft._id.toHexString() },
          metadata: { type, version: draft.version, changedFields: changedFields.join(',') },
        },
        session,
      );
      return this.repository.findPolicy(type, draft.version, session);
    });
    if (!updated) throw new AppError('POLICY_NOT_FOUND', 'Policy draft not found', HttpStatus.NOT_FOUND);
    return this.policyAdmin(updated);
  }

  async discardDraft(typeValue: string, principal: StaffPrincipal) {
    const type = this.policyType(typeValue);
    return this.transaction.run(async (session) => {
      const draft = await this.repository.findDraft(type, session);
      if (!draft) return { discarded: false };
      const deleted = await this.repository.deleteDraft(draft._id, session);
      if (!deleted)
        throw new AppError('INVALID_STATE', 'Policy draft changed before discard', HttpStatus.CONFLICT);
      await this.audit.record(
        {
          action: 'policy.draft_discard',
          actor: this.actor(principal),
          target: { type: 'policy', id: draft._id.toHexString() },
          metadata: { type, version: draft.version },
        },
        session,
      );
      return { discarded: true };
    });
  }

  async publishDraft(typeValue: string, principal: StaffPrincipal) {
    const type = this.policyType(typeValue);
    try {
      const policy = await this.transaction.run(async (session) => {
        const draft = await this.repository.findDraft(type, session);
        if (!draft) throw new AppError('POLICY_NOT_FOUND', 'Policy draft not found', HttpStatus.NOT_FOUND);
        this.policyInput(draft.title, draft.body, false);
        const current = await this.repository.findCurrentPolicy(type, session);
        const now = this.clock.now();
        if (current) {
          const superseded = await this.repository.supersedePublished(current._id, now, session);
          if (!superseded)
            throw new AppError(
              'INVALID_STATE',
              'Published policy changed before publish',
              HttpStatus.CONFLICT,
            );
        }
        const published = await this.repository.publishDraft(draft._id, now, session);
        if (!published)
          throw new AppError('INVALID_STATE', 'Policy draft changed before publish', HttpStatus.CONFLICT);
        await this.audit.record(
          {
            action: 'policy.publish',
            actor: this.actor(principal),
            target: { type: 'policy', id: draft._id.toHexString() },
            metadata: { type, version: draft.version, supersededVersion: current?.version ?? null },
          },
          session,
        );
        return this.repository.findPolicy(type, draft.version, session);
      });
      if (!policy) throw new AppError('POLICY_NOT_FOUND', 'Policy draft not found', HttpStatus.NOT_FOUND);
      return this.policyAdmin(policy);
    } catch (error) {
      return duplicateError(error, 'POLICY_DRAFT_EXISTS', 'A policy version conflict occurred');
    }
  }

  async seedDevContent() {
    return this.transaction.run(async (session) => {
      const actor = { type: 'cli' as const };
      const now = this.clock.now();
      const categorySeeds = [
        { name: 'Getting started', order: 1 },
        { name: 'Practice guidance', order: 2 },
      ];
      const categories: FaqCategory[] = [];
      let categoryCount = 0;
      let faqCount = 0;
      let policyCount = 0;
      for (const seed of categorySeeds) {
        let category = await this.repository.findCategoryByNameKey(seed.name.toLowerCase(), session);
        if (!category) {
          category = await this.repository.insertCategory(
            { ...seed, nameKey: seed.name.toLowerCase(), status: 'active', createdAt: now, updatedAt: now },
            session,
          );
          await this.audit.record(
            {
              action: 'faq_category.create',
              actor,
              target: { type: 'faq_category', id: category._id.toHexString() },
              metadata: { changedFields: 'name,order,status' },
            },
            session,
          );
          categoryCount += 1;
        }
        categories.push(category);
      }
      const faqSeeds = [
        ['How do I begin?', 'Start with a comfortable space and follow the beginner practice.', 1],
        ['How often should I practise?', 'A short, consistent practice is a good place to start.', 2],
        ['What should I bring?', 'Wear comfortable clothes and keep water nearby.', 1],
        ['Can I practise when I am new?', 'Yes. Choose a beginner session and move at your own pace.', 2],
      ] as const;
      for (const [index, seed] of faqSeeds.entries()) {
        const category = categories[index < 2 ? 0 : 1]!;
        const existing = (await this.repository.listFaqs({ categoryId: category._id }, session)).find(
          (faq) => faq.question === seed[0],
        );
        if (existing) continue;
        const faq = await this.repository.insertFaq(
          {
            categoryId: category._id,
            question: seed[0],
            answer: seed[1],
            order: seed[2],
            status: 'published',
            publishedAt: now,
            createdAt: now,
            updatedAt: now,
          },
          session,
        );
        faqCount += 1;
        await this.audit.record(
          {
            action: 'faq.create',
            actor,
            target: { type: 'faq', id: faq._id.toHexString() },
            metadata: {
              categoryId: category._id.toHexString(),
              changedFields: 'categoryId,question,answer,order,status',
            },
          },
          session,
        );
        await this.audit.record(
          {
            action: 'faq.publish',
            actor,
            target: { type: 'faq', id: faq._id.toHexString() },
            metadata: { categoryId: category._id.toHexString(), changedFields: 'status' },
          },
          session,
        );
      }
      for (const type of POLICY_TYPES) {
        if (await this.repository.findCurrentPolicy(type, session)) continue;
        const policy = await this.repository.insertPolicy(
          {
            type,
            version: 1,
            title: this.defaultTitle(type),
            body: 'DEV PLACEHOLDER – not legal text',
            status: 'published',
            publishedAt: now,
            createdAt: now,
            updatedAt: now,
          },
          session,
        );
        policyCount += 1;
        await this.audit.record(
          {
            action: 'policy.publish',
            actor,
            target: { type: 'policy', id: policy._id.toHexString() },
            metadata: { type, version: 1, supersededVersion: null },
          },
          session,
        );
      }
      return { categories: categoryCount, faqs: faqCount, policies: policyCount };
    });
  }

  private async setCategoryStatus(idValue: string, status: FaqCategory['status'], principal: StaffPrincipal) {
    const id = objectId(idValue, 'Category not found');
    const updated = await this.transaction.run(async (session) => {
      const category = await this.repository.findCategory(id, session);
      if (!category) throw new AppError('NOT_FOUND', 'Category not found', HttpStatus.NOT_FOUND);
      if (category.status === status) return category;
      const update = await this.repository.updateCategory(
        id,
        { status, updatedAt: this.clock.now() },
        session,
      );
      if (update.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'Category changed before status update', HttpStatus.CONFLICT);
      await this.audit.record(
        {
          action: status === 'archived' ? 'faq_category.archive' : 'faq_category.restore',
          actor: this.actor(principal),
          target: { type: 'faq_category', id: id.toHexString() },
          metadata: { changedFields: 'status' },
        },
        session,
      );
      const result = await this.repository.findCategory(id, session);
      if (!result) throw new AppError('NOT_FOUND', 'Category not found', HttpStatus.NOT_FOUND);
      return result;
    });
    return this.category(updated);
  }

  private async setFaqStatus(idValue: string, status: FaqStatus, principal: StaffPrincipal) {
    const id = objectId(idValue, 'FAQ not found');
    const updated = await this.transaction.run(async (session) => {
      const faq = await this.repository.findFaq(id, session);
      if (!faq) throw new AppError('NOT_FOUND', 'FAQ not found', HttpStatus.NOT_FOUND);
      if (faq.status === status) return faq;
      const allowed =
        (status === 'published' && faq.status === 'draft') ||
        (status === 'draft' && faq.status === 'published') ||
        (status === 'archived' && (faq.status === 'draft' || faq.status === 'published'));
      if (!allowed) throw new AppError('INVALID_STATE', 'Invalid FAQ status transition', HttpStatus.CONFLICT);
      if (status === 'published') {
        const category = await this.repository.findCategory(faq.categoryId, session);
        if (!category || category.status !== 'active')
          throw new AppError('CATEGORY_NOT_FOUND', 'Category not found', HttpStatus.UNPROCESSABLE_ENTITY);
      }
      const update: Partial<Faq> = { status, updatedAt: this.clock.now() };
      if (status === 'published') update.publishedAt = this.clock.now();
      const changed = await this.repository.updateFaq(id, update, session);
      if (changed.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'FAQ changed before status update', HttpStatus.CONFLICT);
      await this.audit.record(
        {
          action:
            status === 'published' ? 'faq.publish' : status === 'draft' ? 'faq.unpublish' : 'faq.archive',
          actor: this.actor(principal),
          target: { type: 'faq', id: id.toHexString() },
          metadata: { categoryId: faq.categoryId.toHexString(), changedFields: 'status' },
        },
        session,
      );
      const result = await this.repository.findFaq(id, session);
      if (!result) throw new AppError('NOT_FOUND', 'FAQ not found', HttpStatus.NOT_FOUND);
      return result;
    });
    return this.faq(updated);
  }

  private actor(principal: StaffPrincipal) {
    return { type: 'staff' as const, staffId: new ObjectId(principal.staffId) };
  }

  private policyType(value: string): ContentPolicyType {
    if (!isPolicyType(value))
      throw new AppError('VALIDATION_FAILED', 'Invalid policy type', HttpStatus.BAD_REQUEST);
    return value;
  }

  private version(value: string) {
    const version = Number(value);
    if (!Number.isSafeInteger(version) || version <= 0)
      throw new AppError('VALIDATION_FAILED', 'Invalid policy version', HttpStatus.BAD_REQUEST);
    return version;
  }

  private categoryInput(name: string, order: number) {
    if (name.length < 2 || name.length > 60 || !Number.isInteger(order) || order < 0)
      throw new AppError('VALIDATION_FAILED', 'Invalid category', HttpStatus.BAD_REQUEST);
  }

  private faqInput(question: string, answer: string, order: number) {
    if (
      question.length < 5 ||
      question.length > 300 ||
      answer.length < 1 ||
      answer.length > 5000 ||
      !Number.isInteger(order)
    )
      throw new AppError('VALIDATION_FAILED', 'Invalid FAQ', HttpStatus.BAD_REQUEST);
  }

  private policyInput(title: string, body: string, draft: boolean) {
    if (
      title.length < 2 ||
      title.length > 120 ||
      (!draft && (body.length < 1 || body.length > 100000)) ||
      body.length > 100000
    )
      throw new AppError('VALIDATION_FAILED', 'Invalid policy', HttpStatus.BAD_REQUEST);
  }

  private defaultTitle(type: ContentPolicyType) {
    return type.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
  }

  private category(category: FaqCategory) {
    return {
      id: category._id.toHexString(),
      name: category.name,
      order: category.order,
      status: category.status,
      createdAt: category.createdAt.toISOString(),
      updatedAt: category.updatedAt.toISOString(),
    };
  }

  private faq(faq: Faq) {
    return {
      id: faq._id.toHexString(),
      categoryId: faq.categoryId.toHexString(),
      question: faq.question,
      answer: faq.answer,
      order: faq.order,
      status: faq.status,
      ...(faq.publishedAt ? { publishedAt: faq.publishedAt.toISOString() } : {}),
      createdAt: faq.createdAt.toISOString(),
      updatedAt: faq.updatedAt.toISOString(),
    };
  }

  private policyMetadata(policy: PolicyDocument) {
    return {
      type: policy.type,
      version: policy.version,
      title: policy.title,
      status: policy.status,
      ...(policy.publishedAt ? { publishedAt: policy.publishedAt.toISOString() } : {}),
      createdAt: policy.createdAt.toISOString(),
      updatedAt: policy.updatedAt.toISOString(),
    };
  }

  private policyAdmin(policy: PolicyDocument) {
    return { ...this.policyMetadata(policy), body: policy.body };
  }

  private publicPolicy(policy: PolicyDocument) {
    return {
      type: policy.type,
      version: policy.version,
      title: policy.title,
      body: policy.body,
      publishedAt: policy.publishedAt!.toISOString(),
    };
  }
}
