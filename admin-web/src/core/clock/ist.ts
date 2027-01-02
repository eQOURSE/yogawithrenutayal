/**
 * IST (Indian Standard Time) helpers.
 * UTC+5:30 offset is fixed; no DST in India.
 */

export const IST_TIME_ZONE = "Asia/Kolkata";
const IST_OFFSET_MINUTES = 5 * 60 + 30;
const IST_OFFSET_MS = IST_OFFSET_MINUTES * 60 * 1000;

export interface IstDateTimeParts {
  readonly year: number;
  readonly month: number; // 1-12
  readonly day: number;
  readonly hour: number; // 0-23
  readonly minute: number;
}

export interface UtcRange {
  readonly from: string; // Inclusive UTC ISO 8601
  readonly to: string; // Exclusive UTC ISO 8601
}

export function toIST(date: Date): Date {
  return new Date(date.getTime() + IST_OFFSET_MS);
}

export function fromIST(istDate: Date): Date {
  return new Date(istDate.getTime() - IST_OFFSET_MS);
}

export function isMidnightIST(date: Date): boolean {
  const ist = toIST(date);
  return (
    ist.getUTCHours() === 0 &&
    ist.getUTCMinutes() === 0 &&
    ist.getUTCSeconds() === 0
  );
}

export function formatIST(date: Date): string {
  if (Number.isNaN(date.getTime())) {
    return "Invalid date";
  }
  return toIST(date).toISOString();
}

export function formatIst(
  instant: string | Date,
  options?: Intl.DateTimeFormatOptions,
): string {
  const date = typeof instant === "string" ? new Date(instant) : instant;
  if (Number.isNaN(date.getTime())) {
    return "Invalid date";
  }
  const formatter = new Intl.DateTimeFormat("en-GB", {
    timeZone: IST_TIME_ZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    ...options,
  });
  return `${formatter.format(date)} IST`;
}

export function istDateTimeToUtcIso(parts: IstDateTimeParts): string {
  const utcMs =
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      0,
      0,
    ) - IST_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function utcIsoToIstDateTime(instant: string): IstDateTimeParts {
  const utc = new Date(instant);
  const shifted = new Date(utc.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
  };
}

function parseYmd(ymd: string): { year: number; month: number; day: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(ymd.trim());
  if (!match) {
    throw new Error(`Invalid YYYY-MM-DD date: ${ymd}`);
  }
  return {
    year: Number(match[1]),
    month: Number(match[2]),
    day: Number(match[3]),
  };
}

export function istDayRangeToUtc(startDay: string, endDay: string): UtcRange {
  const start = parseYmd(startDay);
  const end = parseYmd(endDay);
  const from = istDateTimeToUtcIso({
    ...start,
    hour: 0,
    minute: 0,
  });
  const nextDayUtc = new Date(
    Date.UTC(end.year, end.month - 1, end.day + 1, 0, 0, 0, 0) - IST_OFFSET_MS,
  );
  return {
    from,
    to: nextDayUtc.toISOString(),
  };
}
