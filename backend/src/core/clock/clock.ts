/**
 * Injectable source of the current instant. Business logic depends on `Clock`, never
 * on `Date.now()` or `new Date()` (AGENTS.md §4), so tests can pin or move time.
 * The abstract class doubles as the Nest DI token.
 */
export abstract class Clock {
  abstract now(): Date;
}

export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}

function toInstant(value: Date | string | number): Date {
  const instant = new Date(value instanceof Date ? value.getTime() : value);
  if (Number.isNaN(instant.getTime())) throw new RangeError('Invalid instant');
  return instant;
}

/** Deterministic clock for tests and simulations. */
export class FixedClock extends Clock {
  private ms: number;

  constructor(instant: Date | string | number) {
    super();
    this.ms = toInstant(instant).getTime();
  }

  now(): Date {
    return new Date(this.ms);
  }

  set(instant: Date | string | number): void {
    this.ms = toInstant(instant).getTime();
  }

  advance(ms: number): void {
    this.ms += ms;
  }
}
