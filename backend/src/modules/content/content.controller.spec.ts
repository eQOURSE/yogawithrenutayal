import {
  FaqCategoryController,
  FaqController,
  PolicyController,
  PublicContentController,
} from './content.controller';
import { ContentService } from './content.service';
import type { StaffPrincipal } from '../staff/staff.types';

const staff: StaffPrincipal = {
  staffId: '507f1f77bcf86cd799439011',
  sessionId: 'session',
  isSuperAdmin: true,
  isOwner: true,
};
const request = { staff } as never;

function serviceMock() {
  return {
    publicFaqs: jest.fn(),
    currentPolicies: jest.fn(),
    currentPolicy: jest.fn(),
    publicPolicyVersion: jest.fn(),
    listCategories: jest.fn(),
    createCategory: jest.fn(),
    updateCategory: jest.fn(),
    archiveCategory: jest.fn(),
    restoreCategory: jest.fn(),
    listFaqs: jest.fn(),
    createFaq: jest.fn(),
    updateFaq: jest.fn(),
    publishFaq: jest.fn(),
    unpublishFaq: jest.fn(),
    archiveFaq: jest.fn(),
    listPolicies: jest.fn(),
    policyVersion: jest.fn(),
    createDraft: jest.fn(),
    updateDraft: jest.fn(),
    discardDraft: jest.fn(),
    publishDraft: jest.fn(),
  } as unknown as jest.Mocked<ContentService>;
}

describe('FR-128, FR-129 and FR-130 content controllers', () => {
  it('delegates every public and admin route to the service', async () => {
    const service = serviceMock();
    const publicController = new PublicContentController(service);
    const categories = new FaqCategoryController(service);
    const faqs = new FaqController(service);
    const policies = new PolicyController(service);

    await publicController.faqs();
    await publicController.currentPolicies();
    await publicController.currentPolicy('terms');
    await publicController.policyVersion('terms', '1');
    await categories.list();
    await categories.create({ name: 'Practice', order: 1 }, request);
    await categories.update('category', { name: 'Updated' }, request);
    await categories.archive('category', request);
    await categories.restore('category', request);
    await faqs.list('category', 'draft');
    await faqs.create({ categoryId: 'category', question: 'Question', answer: 'Answer', order: 1 }, request);
    await faqs.update('faq', { answer: 'Updated' }, request);
    await faqs.publish('faq', request);
    await faqs.unpublish('faq', request);
    await faqs.archive('faq', request);
    await policies.list();
    await policies.version('terms', '1');
    await policies.createDraft('terms', { fromCurrent: false }, request);
    await policies.updateDraft('terms', { title: 'Updated' }, request);
    await policies.discardDraft('terms', request);
    await policies.publishDraft('terms', request);

    expect(service.publicFaqs).toHaveBeenCalled();
    expect(service.currentPolicies).toHaveBeenCalled();
    expect(service.currentPolicy).toHaveBeenCalledWith('terms');
    expect(service.publicPolicyVersion).toHaveBeenCalledWith('terms', '1');
    expect(service.createCategory).toHaveBeenCalledWith({ name: 'Practice', order: 1 }, staff);
    expect(service.listFaqs).toHaveBeenCalledWith('category', 'draft');
    expect(service.createDraft).toHaveBeenCalledWith('terms', { fromCurrent: false }, staff);
  });
});
