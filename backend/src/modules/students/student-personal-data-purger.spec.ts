import { ObjectId } from 'mongodb';
import { FixedClock } from '../../core/clock/clock';
import { StudentPersonalDataPurger } from './student-personal-data-purger';

describe('StudentPersonalDataPurger (FR-011)', () => {
  const id = new ObjectId();
  it('marks the account purged and removes its session', async () => {
    const repository = {
      findById: jest.fn().mockResolvedValue({ _id: id, status: 'pending_deletion' }),
      markPurged: jest.fn().mockResolvedValue({ matchedCount: 1 }),
      deleteSessionForAccount: jest.fn().mockResolvedValue({ deletedCount: 1 }),
    };
    const purger = new StudentPersonalDataPurger(repository as never, new FixedClock('2026-12-17'));
    await expect(purger.purge(id.toHexString(), 'session' as never)).resolves.toBeUndefined();
    expect(repository.markPurged).toHaveBeenCalled();
    expect(repository.deleteSessionForAccount).toHaveBeenCalledWith(id, 'session');
  });

  it('is safe when the account has already changed, but rejects an unexpected session count', async () => {
    const repository = {
      findById: jest.fn().mockResolvedValue(null),
      markPurged: jest.fn(),
      deleteSessionForAccount: jest.fn(),
    };
    const purger = new StudentPersonalDataPurger(repository as never, new FixedClock('2026-12-17'));
    await expect(purger.purge(id.toHexString(), 'session' as never)).resolves.toBeUndefined();
    repository.findById.mockResolvedValue({ _id: id, status: 'pending_deletion' });
    repository.markPurged.mockResolvedValue({ matchedCount: 1 });
    repository.deleteSessionForAccount.mockResolvedValue({ deletedCount: 2 });
    await expect(purger.purge(id.toHexString(), 'session' as never)).rejects.toThrow('Multiple');
    repository.markPurged.mockResolvedValue({ matchedCount: 0 });
    repository.deleteSessionForAccount.mockResolvedValue({ deletedCount: 0 });
    await expect(purger.purge(id.toHexString(), 'session' as never)).rejects.toThrow('changed');
  });
});
