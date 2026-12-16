import { ObjectId } from 'mongodb';
import { ContentRepository } from './content.repository';
import { openTestDatabase, type TestDatabase } from '../../../test/support/mongo';

describe('FR-128, FR-129 and FR-130 narrow content repository writes', () => {
  let database: TestDatabase;
  let repository: ContentRepository;

  beforeAll(async () => {
    database = await openTestDatabase('content-repository');
    repository = new ContentRepository(database.db);
  });

  afterAll(async () => database.drop());

  it('FR-130 exposes intent-specific policy writes only', () => {
    const methods = Object.getOwnPropertyNames(ContentRepository.prototype);
    expect(methods).toEqual(
      expect.arrayContaining(['updateDraftText', 'publishDraft', 'supersedePublished', 'deleteDraft']),
    );
    expect(methods).not.toContain('updateDraft');
  });

  it('FR-130 never changes published or superseded text through policy writes', async () => {
    const publishedId = new ObjectId();
    const supersededId = new ObjectId();
    const now = new Date('2026-01-01T00:00:00.000Z');
    await database.db.collection('policy_documents').insertMany([
      {
        _id: publishedId,
        type: 'terms',
        version: 1,
        title: 'Published',
        body: 'Original',
        status: 'published',
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: supersededId,
        type: 'terms',
        version: 2,
        title: 'Superseded',
        body: 'Original 2',
        status: 'superseded',
        createdAt: now,
        updatedAt: now,
      },
    ]);

    const writes = repository as unknown as {
      updateDraftText?: (id: ObjectId, text: { title: string; body: string }, now: Date) => Promise<boolean>;
      publishDraft: (id: ObjectId, now: Date) => Promise<boolean>;
      supersedePublished: (id: ObjectId, now: Date) => Promise<boolean>;
    };
    const draftWrite = await writes.updateDraftText?.(
      publishedId,
      { title: 'Changed', body: 'Changed' },
      now,
    );
    const publishWrite = await writes.publishDraft(publishedId, now);
    const supersedeWrite = await writes.supersedePublished(supersededId, now);
    const deleteWrite = await repository.deleteDraft(publishedId);

    expect(draftWrite).toEqual(false);
    expect(publishWrite).toEqual(false);
    expect(supersedeWrite).toEqual(false);
    expect(deleteWrite).toEqual(false);
    await expect(
      database.db.collection('policy_documents').findOne({ _id: publishedId }),
    ).resolves.toMatchObject({ title: 'Published', body: 'Original' });
    await expect(
      database.db.collection('policy_documents').findOne({ _id: supersededId }),
    ).resolves.toMatchObject({ title: 'Superseded', body: 'Original 2' });
  });
});
