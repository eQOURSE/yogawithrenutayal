/**
 * Injectable clock for time-dependent logic.
 * All business logic that depends on the current time must use this clock
 * instead of Date.now() / DateTime.now() to keep tests deterministic.
 */

export interface Clock {
  now(): Date;
  today(): Date;
  isSameDay(a: Date, b: Date): boolean;
}

export class SystemClock implements Clock {
  now(): Date {
    return new Date();
  }

  today(): Date {
    const d = new Date();
    d.setHours(0, 0, 0, 0);
    return d;
  }

  isSameDay(a: Date, b: Date): boolean {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }
}

export class MockClock implements Clock {
  private _now: Date;

  constructor(now: Date = new Date()) {
    this._now = now;
  }

  setNow(date: Date): void {
    this._now = date;
  }

  now(): Date {
    return new Date(this._now);
  }

  today(): Date {
    const d = new Date(this._now);
    d.setHours(0, 0, 0, 0);
    return d;
  }

  isSameDay(a: Date, b: Date): boolean {
    return (
      a.getFullYear() === b.getFullYear() &&
      a.getMonth() === b.getMonth() &&
      a.getDate() === b.getDate()
    );
  }
}
