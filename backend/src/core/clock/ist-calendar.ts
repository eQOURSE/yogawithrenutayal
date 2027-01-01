/** A calendar day in India Standard Time, formatted `YYYY-MM-DD`. */
export type IstDay = string & { readonly __brand: 'IstDay' };

/** IST is a fixed UTC+05:30 offset with no daylight saving, so plain arithmetic is exact. */
export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000;
export const IST_TIMEZONE = 'Asia/Kolkata';
const DAY_MS = 24 * 60 * 60 * 1000;
const DAY_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/**
 * IST day arithmetic shared by premieres, attendance, reminders and expiry. Stateless;
 * callers pass instants obtained from the injected Clock.
 */
export class IstCalendar {
  /** Validates and brands a `YYYY-MM-DD` string. */
  parseIstDay(value: string): IstDay {
    const match = DAY_PATTERN.exec(value);
    if (!match) throw new RangeError('IST day must be YYYY-MM-DD');
    const [, y, m, d] = match.map(Number) as [number, number, number, number];
    const utc = new Date(Date.UTC(y, m - 1, d));
    if (utc.getUTCFullYear() !== y || utc.getUTCMonth() !== m - 1 || utc.getUTCDate() !== d) {
      throw new RangeError('IST day is not a valid calendar date');
    }
    return value as IstDay;
  }

  istDayOf(instant: Date): IstDay {
    return new Date(instant.getTime() + IST_OFFSET_MS).toISOString().slice(0, 10) as IstDay;
  }

  /** The UTC instant of 00:00:00.000 IST on `day`. */
  startOfIstDay(day: IstDay): Date {
    const [y, m, d] = this.parseIstDay(day).split('-').map(Number) as [number, number, number];
    return new Date(Date.UTC(y, m - 1, d) - IST_OFFSET_MS);
  }

  /** The first IST midnight strictly after `instant`. */
  nextIstMidnight(instant: Date): Date {
    return this.startOfIstDay(this.addIstDays(this.istDayOf(instant), 1));
  }

  /** The UTC instant of `hour:minute` IST on `day`. */
  atIstTime(day: IstDay, hour: number, minute: number): Date {
    if (!Number.isInteger(hour) || hour < 0 || hour > 23)
      throw new RangeError('hour must be an integer 0-23');
    if (!Number.isInteger(minute) || minute < 0 || minute > 59) {
      throw new RangeError('minute must be an integer 0-59');
    }
    return new Date(this.startOfIstDay(day).getTime() + (hour * 60 + minute) * 60 * 1000);
  }

  addIstDays(day: IstDay, days: number): IstDay {
    if (!Number.isInteger(days)) throw new RangeError('days must be an integer');
    return this.istDayOf(new Date(this.startOfIstDay(day).getTime() + days * DAY_MS));
  }
}
