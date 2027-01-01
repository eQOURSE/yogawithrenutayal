import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { StudentPurgeService } from './student-purge.service';

describe('StudentPurgeService (FR-011)', () => {
  const id = new ObjectId();
  const now = new Date('2026-12-17T00:00:00.000Z');
  const account = (overrides: Record<string, unknown> = {}) => ({
    _id: id,
    firebaseUid: 'firebase-student-1',
    status: 'pending_deletion' as const,
    purgeAfter: new Date('2026-12-16T00:00:00.000Z'),
    createdAt: now,
    updatedAt: now,
    ...overrides,
  });

  function setup(found = account()) {
    const repository = {
      findById: jest.fn().mockResolvedValue(found),
      finishFirebaseDeletion: jest.fn().mockResolvedValue({ matchedCount: 1 }),
    };
    const transaction = { run: jest.fn((callback: (session: string) => unknown) => callback('session')) };
    const audit = { record: jest.fn().mockResolvedValue(undefined) };
    const purger = { name: 'students', purge: jest.fn().mockResolvedValue(undefined) };
    const purgers = { all: jest.fn().mockReturnValue([purger]) };
    const firebase = { deleteUser: jest.fn().mockResolvedValue(undefined) };
    const service = new StudentPurgeService(
      repository as never,
      transaction as never,
      new FixedClock(now),
      audit as never,
      purgers as never,
      firebase as never,
    );
    return { service, repository, transaction, audit, purger, purgers, firebase };
  }

  it('purges due accounts, audits, deletes Firebase and finalizes state', async () => {
    const { service, audit, purger, firebase, repository } = setup();
    await expect(service.purge(id.toHexString())).resolves.toEqual({ purged: true });
    expect(purger.purge).toHaveBeenCalledWith(id.toHexString(), 'session');
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({ action: 'student.purge', actor: { type: 'system' } }),
      'session',
    );
    expect(firebase.deleteUser).toHaveBeenCalledWith('firebase-student-1');
    expect(repository.finishFirebaseDeletion).toHaveBeenCalled();
  });

  it.each([
    ['missing', null],
    ['not due', account({ purgeAfter: new Date('2026-12-18T00:00:00.000Z') })],
    ['already finalized', account({ status: 'purged', firebaseDeletionPending: false })],
  ])('does nothing for %s accounts', async (_name, found) => {
    const { service, audit, firebase } = setup(found as never);
    await expect(service.purge(id.toHexString())).resolves.toEqual({ purged: false });
    expect(audit.record).not.toHaveBeenCalled();
    expect(firebase.deleteUser).not.toHaveBeenCalled();
  });

  it('retries Firebase deletion for a purged account still pending external deletion', async () => {
    const { service, firebase, audit } = setup(account({ status: 'purged', firebaseDeletionPending: true }));
    await expect(service.purge(id.toHexString())).resolves.toEqual({ purged: true });
    expect(firebase.deleteUser).toHaveBeenCalled();
    expect(audit.record).not.toHaveBeenCalled();
  });

  it('rejects malformed ids and preserves Firebase failure for a later retry', async () => {
    const { service, firebase, repository } = setup();
    await expect(service.purge('bad-id')).rejects.toMatchObject({ code: 'NOT_FOUND' });
    firebase.deleteUser.mockRejectedValueOnce(new Error('temporary Firebase outage'));
    await expect(service.purge(id.toHexString())).rejects.toThrow('temporary Firebase outage');
    expect(repository.finishFirebaseDeletion).not.toHaveBeenCalled();
  });

  it('accepts an already-finished finalization and rejects an unexpected count', async () => {
    const first = setup();
    first.repository.findById.mockResolvedValue(account({ status: 'purged', firebaseDeletionPending: true }));
    first.repository.finishFirebaseDeletion.mockResolvedValue({ matchedCount: 0 });
    await expect(first.service.purge(id.toHexString())).resolves.toEqual({ purged: true });
    const second = setup();
    second.repository.findById.mockResolvedValue(
      account({ status: 'purged', firebaseDeletionPending: true }),
    );
    second.repository.finishFirebaseDeletion.mockResolvedValue({ matchedCount: 2 });
    await expect(second.service.purge(id.toHexString())).rejects.toThrow('unexpectedly');
  });
});
