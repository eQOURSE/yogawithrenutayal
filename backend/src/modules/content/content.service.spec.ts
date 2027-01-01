import { MongoServerError, ObjectId } from 'mongodb';
import type { ClientSession } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { ContentRepository } from './content.repository';
import { ContentService, POLICY_TYPES } from './content.service';
import type { Faq, FaqCategory, PolicyDocument } from './content.types';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AuditService } from '../audit/audit.service';
import type { StaffPrincipal } from '../staff/staff.types';

const principal: StaffPrincipal = {
  staffId: '507f1f77bcf86cd799439011',
  sessionId: 'session',
  isSuperAdmin: true,
  isOwner: true,
};
const now = new Date('2026-01-01T00:00:00.000Z');
const categoryId = new ObjectId('507f1f77bcf86cd799439012');
const faqId = new ObjectId('507f1f77bcf86cd799439013');
const policyId = new ObjectId('507f1f77bcf86cd799439014');

function category(overrides: Partial<FaqCategory> = {}): FaqCategory {
  return {
    _id: categoryId,
    name: 'Practice',
    nameKey: 'practice',
    order: 1,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function faq(overrides: Partial<Faq> = {}): Faq {
  return {
    _id: faqId,
    categoryId,
    question: 'How do I start?',
    answer: 'Start slowly.',
    order: 1,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function policy(overrides: Partial<PolicyDocument> = {}): PolicyDocument {
  return {
    _id: policyId,
    type: 'terms',
    version: 1,
    title: 'Terms',
    body: '# Terms',
    status: 'draft',
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function setup() {
  const repository = {
    publicFaqs: jest.fn(),
    listPolicies: jest.fn().mockResolvedValue([]),
    findCurrentPolicy: jest.fn(),
    findPolicy: jest.fn(),
    listCategories: jest.fn().mockResolvedValue([]),
    findCategory: jest.fn(),
    findCategoryByNameKey: jest.fn(),
    insertCategory: jest.fn(),
    updateCategory: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    listFaqs: jest.fn().mockResolvedValue([]),
    findFaq: jest.fn(),
    insertFaq: jest.fn(),
    updateFaq: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    findDraft: jest.fn(),
    findMaxVersion: jest.fn(),
    insertPolicy: jest.fn(),
    updateDraft: jest.fn(),
    supersedePublished: jest.fn().mockResolvedValue(true),
    publishDraft: jest.fn().mockResolvedValue(true),
    deleteDraft: jest.fn().mockResolvedValue(true),
    updateDraftText: jest.fn().mockResolvedValue(true),
  } as unknown as jest.Mocked<ContentRepository>;
  const transaction = {
    run: jest.fn(async (callback: (session: ClientSession) => Promise<unknown>) =>
      callback({} as ClientSession),
    ),
  } as unknown as TransactionRunner;
  const audit = { record: jest.fn().mockResolvedValue(undefined) } as unknown as jest.Mocked<AuditService>;
  const service = new ContentService(repository, transaction, new FixedClock(now), audit);
  return { repository, transaction, audit, service };
}

describe('FR-128, FR-129, FR-130 and FR-131 content service', () => {
  it('FR-128 projects public content and validates policy reads', async () => {
    const { service, repository } = setup();
    repository.publicFaqs.mockResolvedValue({ categories: [] });
    expect(await service.publicFaqs()).toEqual({ categories: [] });
    repository.listPolicies.mockResolvedValue([
      policy({ status: 'published', publishedAt: now }),
      policy({ status: 'superseded' }),
    ]);
    expect(await service.currentPolicies()).toEqual({
      items: [{ type: 'terms', version: 1, title: 'Terms', publishedAt: now.toISOString() }],
    });
    repository.findCurrentPolicy.mockResolvedValue(policy({ status: 'published', publishedAt: now }));
    expect((await service.currentPolicy('terms')).body).toBe('# Terms');
    repository.findPolicy.mockResolvedValue(policy({ status: 'superseded', publishedAt: now }));
    expect((await service.publicPolicyVersion('terms', '1')).version).toBe(1);
    repository.findPolicy.mockResolvedValue(policy({ status: 'draft' }));
    await expect(service.publicPolicyVersion('terms', '1')).rejects.toMatchObject({
      code: 'POLICY_NOT_FOUND',
    });
    await expect(service.currentPolicy('bad')).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });
    await expect(service.publicPolicyVersion('terms', '0')).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    repository.findCurrentPolicy.mockResolvedValue(null);
    await expect(service.currentPolicy('terms')).rejects.toMatchObject({ code: 'POLICY_NOT_FOUND' });
  });

  it('FR-129 covers category validation, CRUD and idempotent statuses', async () => {
    const { service, repository } = setup();
    repository.insertCategory.mockResolvedValue(category());
    await expect(
      service.createCategory({ name: ' Pr\u0001actice ', order: 1 }, principal),
    ).resolves.toMatchObject({ name: 'Practice' });
    repository.findCategoryByNameKey.mockResolvedValue(category());
    await expect(service.createCategory({ name: 'Practice', order: 1 }, principal)).rejects.toMatchObject({
      code: 'CATEGORY_NAME_TAKEN',
    });
    await expect(service.createCategory({ name: 'x', order: 1 }, principal)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    repository.findCategory.mockResolvedValue(category());
    await expect(service.updateCategory(categoryId.toHexString(), {}, principal)).resolves.toMatchObject({
      name: 'Practice',
    });
    repository.findCategory.mockResolvedValue(category());
    repository.findCategoryByNameKey.mockResolvedValue(null);
    repository.updateCategory.mockResolvedValue({
      acknowledged: true,
      matchedCount: 1,
      modifiedCount: 1,
    } as never);
    await expect(
      service.updateCategory(categoryId.toHexString(), { name: 'New name' }, principal),
    ).resolves.toMatchObject({ name: 'Practice' });
    repository.findCategory.mockResolvedValue(category({ status: 'archived' }));
    await expect(service.archiveCategory(categoryId.toHexString(), principal)).resolves.toMatchObject({
      status: 'archived',
    });
    await expect(service.restoreCategory(categoryId.toHexString(), principal)).resolves.toMatchObject({
      status: 'archived',
    });
    repository.findCategory.mockResolvedValue(null);
    await expect(service.archiveCategory(categoryId.toHexString(), principal)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(service.listCategories()).resolves.toEqual([]);
  });

  it('FR-129 covers FAQ validation, editing and all lifecycle branches', async () => {
    const { service, repository } = setup();
    repository.listFaqs.mockResolvedValue([faq()]);
    await expect(service.listFaqs(categoryId.toHexString(), 'draft')).resolves.toHaveLength(1);
    await expect(service.listFaqs()).resolves.toHaveLength(1);
    repository.findCategory.mockResolvedValue(category());
    repository.insertFaq.mockResolvedValue(faq());
    await expect(
      service.createFaq(
        { categoryId: categoryId.toHexString(), question: 'How do I start?', answer: 'Start', order: 1 },
        principal,
      ),
    ).resolves.toMatchObject({ id: faqId.toHexString() });
    repository.findCategory.mockResolvedValue(category({ status: 'archived' }));
    await expect(
      service.createFaq(
        { categoryId: categoryId.toHexString(), question: 'How do I start?', answer: 'Start', order: 1 },
        principal,
      ),
    ).rejects.toMatchObject({ code: 'CATEGORY_NOT_FOUND' });
    repository.findFaq.mockResolvedValue(faq());
    await expect(service.updateFaq(faqId.toHexString(), {}, principal)).resolves.toMatchObject({
      id: faqId.toHexString(),
    });
    repository.findCategory.mockResolvedValue(category());
    repository.findFaq.mockResolvedValue(faq());
    await expect(
      service.updateFaq(faqId.toHexString(), { answer: 'Changed' }, principal),
    ).resolves.toMatchObject({ id: faqId.toHexString() });
    await expect(service.publishFaq(faqId.toHexString(), principal)).resolves.toBeDefined();
    repository.findFaq.mockResolvedValue(faq({ status: 'published' }));
    repository.findCategory.mockResolvedValue(category());
    await expect(service.unpublishFaq(faqId.toHexString(), principal)).resolves.toBeDefined();
    repository.findFaq.mockResolvedValue(faq({ status: 'archived' }));
    await expect(service.archiveFaq(faqId.toHexString(), principal)).resolves.toMatchObject({
      status: 'archived',
    });
    repository.findFaq.mockResolvedValue(null);
    await expect(service.publishFaq(faqId.toHexString(), principal)).rejects.toMatchObject({
      code: 'NOT_FOUND',
    });
    await expect(service.listFaqs('bad')).rejects.toMatchObject({ code: 'NOT_FOUND' });
  });

  it('FR-130 covers drafts, versioning, immutable reads, and discard', async () => {
    const { service, repository } = setup();
    repository.findDraft.mockResolvedValue(null);
    repository.findMaxVersion.mockResolvedValue(null);
    repository.insertPolicy.mockResolvedValue(policy());
    await expect(service.createDraft('terms', { fromCurrent: false }, principal)).resolves.toMatchObject({
      version: 1,
    });
    repository.findDraft.mockResolvedValue(policy());
    await expect(service.createDraft('terms', { fromCurrent: false }, principal)).rejects.toMatchObject({
      code: 'POLICY_DRAFT_EXISTS',
    });
    repository.findDraft.mockResolvedValue(policy());
    repository.findPolicy.mockResolvedValue(policy({ title: 'Changed', body: 'Changed' }));
    await expect(
      service.updateDraft('terms', { title: 'Changed', body: 'Changed' }, principal),
    ).resolves.toMatchObject({ title: 'Changed' });
    await expect(service.updateDraft('terms', {}, principal)).resolves.toMatchObject({ title: 'Terms' });
    repository.findDraft.mockResolvedValue(null);
    await expect(service.discardDraft('terms', principal)).resolves.toEqual({ discarded: false });
    repository.findDraft.mockResolvedValue(policy());
    await expect(service.discardDraft('terms', principal)).resolves.toEqual({ discarded: true });
    repository.findDraft.mockResolvedValue(policy({ body: '' }));
    await expect(service.publishDraft('terms', principal)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
    repository.findDraft.mockResolvedValue(policy({ body: '# Terms' }));
    repository.findCurrentPolicy.mockResolvedValue(
      policy({ status: 'published', version: 1, publishedAt: now }),
    );
    repository.findPolicy.mockResolvedValue(policy({ status: 'published', version: 2, publishedAt: now }));
    await expect(service.publishDraft('terms', principal)).resolves.toMatchObject({ body: '# Terms' });
    await expect(service.policyVersion('terms', '1')).resolves.toBeDefined();
    repository.findPolicy.mockResolvedValue(null);
    await expect(service.policyVersion('terms', '1')).rejects.toMatchObject({ code: 'POLICY_NOT_FOUND' });
    await expect(service.createDraft('bad', { fromCurrent: false }, principal)).rejects.toMatchObject({
      code: 'VALIDATION_FAILED',
    });
  });

  it('FR-130 and FR-131 seed all content idempotently through the CLI actor', async () => {
    const { service, repository, audit } = setup();
    repository.findCategoryByNameKey.mockResolvedValue(null);
    repository.insertCategory.mockImplementation((value) =>
      Promise.resolve({ ...value, _id: new ObjectId() }),
    );
    repository.listFaqs.mockResolvedValue([]);
    repository.insertFaq.mockImplementation((value) => Promise.resolve({ ...value, _id: new ObjectId() }));
    repository.findCurrentPolicy.mockResolvedValue(null);
    repository.insertPolicy.mockImplementation((value) => Promise.resolve({ ...value, _id: new ObjectId() }));
    await expect(service.seedDevContent()).resolves.toEqual({
      categories: 2,
      faqs: 4,
      policies: POLICY_TYPES.length,
    });
    expect(audit.record).toHaveBeenCalled();
    repository.findCategoryByNameKey.mockResolvedValue(category());
    repository.listFaqs.mockResolvedValue([
      faq({ question: 'How do I begin?' }),
      faq({ question: 'How often should I practise?' }),
      faq({ question: 'What should I bring?' }),
      faq({ question: 'Can I practise when I am new?' }),
    ]);
    repository.findCurrentPolicy.mockResolvedValue(policy({ status: 'published' }));
    await expect(service.seedDevContent()).resolves.toEqual({
      categories: 0,
      faqs: 0,
      policies: 0,
    });
  });

  it('FR-128 and FR-129 cover conflict, missing-parent and validation failures', async () => {
    const { service, repository } = setup();
    repository.listPolicies.mockResolvedValue([policy({ status: 'published', publishedAt: now })]);
    await expect(service.listPolicies()).resolves.toHaveLength(1);

    repository.findCategory.mockResolvedValue(category());
    repository.findCategoryByNameKey.mockResolvedValue(category({ _id: new ObjectId() }));
    await expect(
      service.updateCategory(categoryId.toHexString(), { name: 'Other' }, principal),
    ).rejects.toMatchObject({
      code: 'CATEGORY_NAME_TAKEN',
    });

    repository.findCategoryByNameKey.mockResolvedValue(null);
    repository.insertCategory.mockRejectedValue(new MongoServerError({ message: 'duplicate', code: 11000 }));
    await expect(service.createCategory({ name: 'Other', order: 1 }, principal)).rejects.toMatchObject({
      code: 'CATEGORY_NAME_TAKEN',
    });

    repository.findFaq.mockResolvedValue(faq());
    repository.findCategory.mockResolvedValue(null);
    await expect(
      service.updateFaq(faqId.toHexString(), { answer: 'Changed' }, principal),
    ).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
    });
    await expect(
      service.createFaq(
        { categoryId: categoryId.toHexString(), question: 'Valid question', answer: '', order: 1 },
        principal,
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_FAILED' });

    repository.findFaq.mockResolvedValue(faq());
    await expect(service.publishFaq(faqId.toHexString(), principal)).rejects.toMatchObject({
      code: 'CATEGORY_NOT_FOUND',
    });
  });

  it('FR-130 rejects an update when the draft changes before the write', async () => {
    const { service, repository, audit } = setup();
    const draft = policy();
    repository.findDraft.mockResolvedValue(draft);
    repository.updateDraftText.mockResolvedValue(false);
    repository.findPolicy.mockResolvedValue(policy({ status: 'published', body: 'Published body' }));

    await expect(service.updateDraft('terms', { body: 'Changed body' }, principal)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(audit.record).not.toHaveBeenCalled();
    expect((await repository.findPolicy('terms', 1))?.body).toBe('Published body');
  });

  it('FR-130 rejects a discard when the draft was already published', async () => {
    const { service, repository, audit } = setup();
    repository.findDraft.mockResolvedValue(policy({ status: 'draft' }));
    repository.deleteDraft.mockResolvedValue(false);

    await expect(service.discardDraft('terms', principal)).rejects.toMatchObject({ code: 'INVALID_STATE' });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('FR-129 rejects FAQ and category status writes that match nothing', async () => {
    const { service, repository, audit } = setup();
    repository.findFaq.mockResolvedValue(faq({ status: 'draft' }));
    repository.findCategory.mockResolvedValue(category());
    repository.updateFaq.mockResolvedValue({ matchedCount: 0 } as never);
    await expect(service.publishFaq(faqId.toHexString(), principal)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(audit.record).not.toHaveBeenCalled();

    repository.findCategory.mockResolvedValue(category({ status: 'active' }));
    repository.updateCategory.mockResolvedValue({ matchedCount: 0 } as never);
    await expect(service.archiveCategory(categoryId.toHexString(), principal)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('FR-129 allows only valid FAQ status transitions', async () => {
    const { service, repository } = setup();
    repository.findFaq.mockResolvedValue(faq({ status: 'published' }));
    await expect(service.publishFaq(faqId.toHexString(), principal)).resolves.toMatchObject({
      status: 'published',
    });
    await expect(service.archiveFaq(faqId.toHexString(), principal)).resolves.toBeDefined();

    repository.findFaq.mockResolvedValue(faq({ status: 'draft' }));
    await expect(service.unpublishFaq(faqId.toHexString(), principal)).resolves.toMatchObject({
      status: 'draft',
    });
    repository.findFaq.mockResolvedValue(faq({ status: 'archived' }));
    await expect(service.unpublishFaq(faqId.toHexString(), principal)).rejects.toMatchObject({
      code: 'INVALID_STATE',
    });
  });
});
