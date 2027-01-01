import { Clock, FixedClock, SystemClock } from './clock';

describe('Clock (AGENTS.md §4 injectable clock)', () => {
  it('SystemClock reads the wall clock', () => {
    const before = Date.now();
    const now = new SystemClock().now().getTime();
    expect(now).toBeGreaterThanOrEqual(before);
  });

  it('FixedClock returns the configured instant', () => {
    const clock: Clock = new FixedClock('2026-12-10T00:30:00.000Z');
    expect(clock.now().toISOString()).toBe('2026-12-10T00:30:00.000Z');
  });

  it('FixedClock returns copies so callers cannot move time by mutation', () => {
    const clock = new FixedClock('2026-12-10T00:30:00.000Z');
    clock.now().setUTCFullYear(2000);
    expect(clock.now().toISOString()).toBe('2026-12-10T00:30:00.000Z');
  });

  it('FixedClock can be set and advanced', () => {
    const clock = new FixedClock('2026-12-09T18:29:59.000Z');
    clock.advance(1_000);
    expect(clock.now().toISOString()).toBe('2026-12-09T18:30:00.000Z');
    clock.set('2027-01-01T00:00:00.000Z');
    expect(clock.now().toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('FixedClock rejects invalid instants', () => {
    expect(() => new FixedClock('not-a-date')).toThrow(RangeError);
  });
});
