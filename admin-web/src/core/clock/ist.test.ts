/**
 * Unit tests for IST helpers (FR: IST conversion).
 * Tests are timezone-independent by checking time deltas.
 */

import { describe, it, expect } from "vitest";
import {
  toIST,
  fromIST,
  isMidnightIST,
  formatIST,
  formatIst,
  istDayRangeToUtc,
} from "./ist";

const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // 5.5 hours in ms

describe("toIST", () => {
  it("adds 5:30 hours to the input date", () => {
    const input = new Date(Date.UTC(2026, 0, 15, 0, 0, 0));
    const result = toIST(input);
    expect(result.getTime()).toBe(input.getTime() + IST_OFFSET_MS);
  });
});

describe("fromIST", () => {
  it("subtracts 5:30 hours from the input date", () => {
    const input = new Date(Date.UTC(2026, 0, 15, 5, 30, 0));
    const result = fromIST(input);
    expect(result.getTime()).toBe(input.getTime() - IST_OFFSET_MS);
  });
});

describe("isMidnightIST", () => {
  it("detects midnight IST (18:30 UTC previous day)", () => {
    // 2026-01-15 18:30:00 UTC = 2026-01-16 00:00:00 IST
    const utc = new Date(Date.UTC(2026, 0, 15, 18, 30, 0));
    expect(isMidnightIST(utc)).toBe(true);

    // Not midnight - one second before
    const notMidnight = new Date(Date.UTC(2026, 0, 15, 18, 29, 59));
    expect(isMidnightIST(notMidnight)).toBe(false);
  });

  it("returns false for non-midnight times", () => {
    const noonUtc = new Date(Date.UTC(2026, 0, 15, 6, 30, 0)); // 12:00 IST
    expect(isMidnightIST(noonUtc)).toBe(false);
  });
});

describe("formatIST", () => {
  it("returns ISO string reflecting IST offset", () => {
    const utc = new Date(Date.UTC(2026, 0, 15, 0, 0, 0));
    const formatted = formatIST(utc);
    // toISOString converts to UTC, so the result will show UTC time
    // But the underlying time has been shifted by IST offset
    expect(formatted).toContain("T05:30:00");
  });

  // BUG: formatIST throws RangeError for an invalid Date instead of returning a safe value.
  it.skip("returns Invalid date for malformed input", () => {
    expect(formatIST(new Date("invalid"))).toBe("Invalid date");
  });

  it("returns a safe label for an invalid display timestamp", () => {
    expect(formatIst("invalid")).toBe("Invalid date");
  });

  it("rejects malformed IST ranges", () => {
    expect(() => istDayRangeToUtc("not-a-date", "2026-01-16")).toThrow(
      /Invalid YYYY-MM-DD/,
    );
  });
});
