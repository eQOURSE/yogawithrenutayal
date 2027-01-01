import { FixedClock } from '../../clock/clock';
import { RateLimitGuard } from './rate-limit';

describe('Mongo rate limiter (FR-110, FR-111)', () => {
  it('counts requests, hashes the IP, and returns Retry-After when exceeded', async () => {
    const updates: Array<{ _id: string }> = [];
    const collection = {
      findOneAndUpdate: jest.fn((filter: { _id: string }) => {
        updates.push(filter);
        return { _id: filter._id, count: 11, expiresAt: new Date('2026-12-12T00:15:00Z') };
      }),
    };
    const db = { collection: jest.fn(() => collection) } as never;
    const guard = new RateLimitGuard(db, new FixedClock('2026-12-12T00:00:00Z'));
    const response = { setHeader: jest.fn() };
    const handler = () => undefined;
    Reflect.defineMetadata('rate-limit', { name: 'staff', limit: 10, windowSeconds: 900 }, handler);
    const context = {
      getHandler: () => handler,
      switchToHttp: () => ({ getRequest: () => ({ ip: '127.0.0.1' }), getResponse: () => response }),
    };
    await expect(guard.canActivate(context as never)).rejects.toMatchObject({ code: 'RATE_LIMITED' });
    expect(updates[0]?._id).toMatch(/^staff:[a-f0-9]{64}$/);
    expect(response.setHeader).toHaveBeenCalledWith('Retry-After', expect.any(Number));
  });

  it('allows unannotated and under-limit requests', async () => {
    const collection = {
      findOneAndUpdate: jest.fn(() => ({ _id: 'x', count: 1, expiresAt: new Date('2026-12-12T00:15:00Z') })),
    };
    const db = { collection: jest.fn(() => collection) } as never;
    const guard = new RateLimitGuard(db, new FixedClock('2026-12-12T00:00:00Z'));
    const bare = { getHandler: () => () => undefined, switchToHttp: () => ({}) };
    await expect(guard.canActivate(bare as never)).resolves.toBe(true);
    const handler = () => undefined;
    Reflect.defineMetadata('rate-limit', { name: 'staff', limit: 10, windowSeconds: 900 }, handler);
    const context = {
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({ ip: undefined }),
        getResponse: () => ({ setHeader: jest.fn() }),
      }),
    };
    await expect(guard.canActivate(context as never)).resolves.toBe(true);
  });

  it('keeps the expiry fixed while a window is active and resets all fields after expiry (FR-110)', async () => {
    const collection = {
      findOneAndUpdate: jest.fn(() => ({
        _id: 'x',
        count: 1,
        expiresAt: new FixedClock('2026-12-12T00:15:00Z').now(),
      })),
    };
    const db = { collection: jest.fn(() => collection) } as never;
    const guard = new RateLimitGuard(db, new FixedClock('2026-12-12T00:00:00Z'));
    const handler = () => undefined;
    Reflect.defineMetadata('rate-limit', { name: 'staff', limit: 10, windowSeconds: 900 }, handler);
    await guard.canActivate({
      getHandler: () => handler,
      switchToHttp: () => ({
        getRequest: () => ({ ip: '127.0.0.1' }),
        getResponse: () => ({ setHeader: jest.fn() }),
      }),
    } as never);
    const calls = collection.findOneAndUpdate.mock.calls as unknown as unknown[][];
    const update = calls[0]?.[1] as Array<{
      $set: { expiresAt: unknown };
    }>;
    expect(update[0]?.$set.expiresAt).toEqual({
      $cond: [
        expect.objectContaining({ $gt: ['$expiresAt', expect.anything()] }),
        '$expiresAt',
        expect.anything(),
      ],
    });
  });
});
