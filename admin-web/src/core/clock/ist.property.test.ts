/**
 * Property & unit tests for IST conversion helpers (FR-013, FR-089, FR-115).
 * Property 1: IST day conversion round-trip.
 */

import { describe, it, expect } from "vitest";
import fc from "fast-check";
import {
  formatIst,
  istDateTimeToUtcIso,
  utcIsoToIstDateTime,
  istDayRangeToUtc,
} from "./ist";

describe("IST conversions (FR-013, FR-089, FR-115)", () => {
  it("FR-115 Property 1: istDayRangeToUtc produces a 24h half-open range matching IST midnight", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2020, max: 2035 }),
        fc.integer({ min: 1, max: 12 }),
        fc.integer({ min: 1, max: 28 }),
        (year, month, day) => {
          const pad = (n: number) => String(n).padStart(2, "0");
          const dayStr = `${year}-${pad(month)}-${pad(day)}`;
          const range = istDayRangeToUtc(dayStr, dayStr);
          const fromMs = new Date(range.from).getTime();
          const toMs = new Date(range.to).getTime();

          expect(toMs - fromMs).toBe(24 * 60 * 60 * 1000);

          const startParts = utcIsoToIstDateTime(range.from);
          expect(startParts).toEqual({
            year,
            month,
            day,
            hour: 0,
            minute: 0,
          });

          const endParts = utcIsoToIstDateTime(range.to);
          expect(endParts.hour).toBe(0);
          expect(endParts.minute).toBe(0);
        },
      ),
      { numRuns: 100 },
    );
  });

  it("FR-115 handles the 18:30 UTC midnight IST boundary", () => {
    // 2026-12-15T18:30:00.000Z === 2026-12-16 00:00 IST
    const parts = utcIsoToIstDateTime("2026-12-15T18:30:00.000Z");
    expect(parts).toEqual({
      year: 2026,
      month: 12,
      day: 16,
      hour: 0,
      minute: 0,
    });

    const roundTrip = istDateTimeToUtcIso(parts);
    expect(roundTrip).toBe("2026-12-15T18:30:00.000Z");
  });

  it("FR-089 formats instant in Asia/Kolkata timezone", () => {
    const formatted = formatIst("2026-12-15T18:30:00.000Z");
    expect(formatted).toContain("16 Dec 2026");
    expect(formatted).toContain("00:00");
  });
});
