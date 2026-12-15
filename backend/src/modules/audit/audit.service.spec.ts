import { FixedClock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { MongoServerError, ObjectId } from 'mongodb';
import { AuditService } from './audit.service';

describe('FR-115 audit service', () => {
  const validInput = () => ({
    action: 'staff.sign_in' as const,
    actor: { type: 'staff' as const, staffId: new ObjectId() },
    target: { type: 'staff', id: '1' },
    metadata: {},
  });

  function serviceWith(repository: Record<string, jest.Mock>) {
    return new AuditService(repository as never, new FixedClock('2026-01-01T00:00:00Z'));
  }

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
    const service = new AuditService(repository as never, new FixedClock('2026-01-01T00:00:00Z'));
    const session = {} as never;

    await service.record(
      {
        action: 'staff.sign_in',
        actor: { type: 'staff', staffId: new ObjectId() },
        target: { type: 'staff', id: '1' },
        metadata: {},
      },
      session,
    );

    expect(inserted).toHaveLength(1);
    expect(inserted[0]).toMatchObject({ seq: 1, prevHash: '0'.repeat(64), action: 'staff.sign_in' });
    expect(repository.advanceHead).toHaveBeenCalled();
  });

  it('FR-115 rejects an invalid action with a stable validation error', async () => {
    const service = serviceWith({ head: jest.fn(), insert: jest.fn(), advanceHead: jest.fn() });

    await expect(
      service.record({ ...validInput(), action: 'not-an-audit-action' as never }, {} as never),
    ).rejects.toMatchObject({ code: 'AUDIT_EVENT_INVALID', status: 500 });
  });

  it('FR-115 converts a valid staff id string and preserves a reason', async () => {
    const inserted: Record<string, unknown>[] = [];
    const service = serviceWith({
      head: jest.fn().mockResolvedValue({ seq: 0, hash: '0'.repeat(64) }),
      insert: jest.fn((event: Record<string, unknown>) => void inserted.push(event)),
      advanceHead: jest.fn().mockResolvedValue(true),
    });
    await service.record(
      {
        ...validInput(),
        actor: { type: 'staff', staffId: '507f1f77bcf86cd799439011' } as never,
        reason: 'approved',
      },
      {} as never,
    );
    expect(inserted[0]).toMatchObject({
      actor: { staffId: new ObjectId('507f1f77bcf86cd799439011') },
      reason: 'approved',
    });
  });

  it('FR-115 requires a transaction session', async () => {
    const service = serviceWith({ head: jest.fn(), insert: jest.fn(), advanceHead: jest.fn() });
    await expect(service.record(validInput(), undefined as never)).rejects.toThrow(
      'AuditService.record requires a transaction session',
    );
  });

  it('FR-117 marks a head update conflict as transient', async () => {
    const service = serviceWith({
      head: jest.fn().mockResolvedValue({ seq: 0, hash: '0'.repeat(64) }),
      insert: jest.fn(),
      advanceHead: jest.fn().mockResolvedValue(false),
    });
    await expect(service.record(validInput(), {} as never)).rejects.toBeInstanceOf(MongoServerError);
    try {
      await service.record(validInput(), {} as never);
    } catch (error) {
      expect((error as MongoServerError).hasErrorLabel('TransientTransactionError')).toBe(true);
    }
  });

  it.each([
    ['unknown actor type', { type: 'admin' }],
    ['staff actor without staffId', { type: 'staff' }],
    ['staff actor with invalid staffId', { type: 'staff', staffId: 'not-an-object-id' }],
    ['system actor with staffId', { type: 'system', staffId: new ObjectId() }],
  ])('FR-115 rejects %s', async (_case, actor) => {
    const service = serviceWith({ head: jest.fn(), insert: jest.fn(), advanceHead: jest.fn() });

    await expect(service.record({ ...validInput(), actor } as never, {} as never)).rejects.toMatchObject({
      code: 'AUDIT_EVENT_INVALID',
      status: 500,
    });
  });

  it('FR-115 rejects sensitive metadata keys case-insensitively', async () => {
    const service = serviceWith({ head: jest.fn(), insert: jest.fn(), advanceHead: jest.fn() });

    await expect(
      service.record({ ...validInput(), metadata: { eMaIl: 'secret@example.test' } }, {} as never),
    ).rejects.toMatchObject({ code: 'AUDIT_EVENT_INVALID', status: 500 });
  });

  it('FR-115 rejects object metadata values', async () => {
    const service = serviceWith({ head: jest.fn(), insert: jest.fn(), advanceHead: jest.fn() });

    await expect(
      service.record({ ...validInput(), metadata: { nested: { value: true } } as never }, {} as never),
    ).rejects.toMatchObject({ code: 'AUDIT_EVENT_INVALID', status: 500 });
  });

  it('FR-115 rejects a reason longer than 500 characters', async () => {
    const service = serviceWith({ head: jest.fn(), insert: jest.fn(), advanceHead: jest.fn() });

    await expect(
      service.record({ ...validInput(), reason: 'x'.repeat(501) }, {} as never),
    ).rejects.toMatchObject({ code: 'AUDIT_EVENT_INVALID', status: 500 });
  });

  it('FR-117 fails closed when the audit head is missing and rolls back the business transaction', async () => {
    const repository = {
      head: jest.fn().mockResolvedValue(null),
      insert: jest.fn(),
      advanceHead: jest.fn(),
    };
    const service = serviceWith(repository);
    const businessWrites: string[] = [];
    const runBusinessTransaction = async () => {
      businessWrites.push('business-change');
      try {
        await service.record(validInput(), {} as never);
      } catch (error) {
        businessWrites.length = 0;
        throw error;
      }
    };

    await expect(runBusinessTransaction()).rejects.toBeInstanceOf(AppError);
    await expect(runBusinessTransaction()).rejects.toMatchObject({
      code: 'AUDIT_CHAIN_UNAVAILABLE',
      status: 503,
    });
    expect(businessWrites).toEqual([]);
    expect(repository.insert).not.toHaveBeenCalled();
  });
});
