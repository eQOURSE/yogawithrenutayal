import { FixedClock } from '../../core/clock/clock';
import { AuditService } from './audit.service';

describe('FR-115 audit service', () => {
  it('writes linked sequence one inside the caller transaction', async () => {
    const inserted: Record<string, unknown>[] = [];
    const repository = {
      head: jest.fn().mockResolvedValue({ seq: 0, hash: '0'.repeat(64) }),
      insert: jest.fn((event: Record<string, unknown>) => {
        inserted.push(event);
        return Promise.resolve();
      }),
      advanceHead: jest.fn().mockResolvedValue(true),
    };
    const service = new AuditService(repository, new FixedClock('2026-01-01T00:00:00Z'));
    const session = {} as never;

    await service.record(
      { action: 'staff.sign_in', actor: { type: 'staff' }, target: { type: 'staff', id: '1' }, metadata: {} },
      session,
    );

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ seq: 1, prevHash: '0'.repeat(64), action: 'staff.sign_in' });
    expect(repository.advanceHead).toHaveBeenCalled();
  });
});
