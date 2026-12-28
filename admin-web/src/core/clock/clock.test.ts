/**
 * Unit tests for the injectable clock (FR: time-dependent logic).
 */

import { describe, it, expect } from "vitest";
import { SystemClock, MockClock } from "./clock";

describe("SystemClock", () => {
  it("returns the current date", () => {
    const clock = new SystemClock();
    const before = new Date();
    const now = clock.now();
    const after = new Date();
    expect(now.getTime()).toBeGreaterThanOrEqual(before.getTime());
    expect(now.getTime()).toBeLessThanOrEqual(after.getTime());
  });

  it("returns today with time zeroed", () => {
    const clock = new SystemClock();
    const today = clock.today();
    expect(today.getHours()).toBe(0);
    expect(today.getMinutes()).toBe(0);
    expect(today.getSeconds()).toBe(0);
    expect(today.getMilliseconds()).toBe(0);
  });

  it("checks same day correctly", () => {
    const clock = new SystemClock();
    const d1 = new Date(2026, 0, 15, 10, 30);
    const d2 = new Date(2026, 0, 15, 14, 45);
    const d3 = new Date(2026, 0, 16, 9, 0);
    expect(clock.isSameDay(d1, d2)).toBe(true);
    expect(clock.isSameDay(d1, d3)).toBe(false);
    expect(clock.isSameDay(d1, new Date(2027, 0, 15, 10, 30))).toBe(false);
    expect(clock.isSameDay(d1, new Date(2026, 1, 15, 10, 30))).toBe(false);
  });
});

describe("MockClock", () => {
  it("allows setting a fixed time", () => {
    const fixed = new Date(2026, 0, 15, 6, 0, 0);
    const clock = new MockClock(fixed);
    expect(clock.now().getHours()).toBe(6);
    expect(clock.now().getMinutes()).toBe(0);
  });

  it("is immutable - now() returns a copy", () => {
    const clock = new MockClock(new Date(2026, 0, 15));
    const now1 = clock.now();
    now1.setHours(99);
    const now2 = clock.now();
    expect(now2.getHours()).not.toBe(99);
  });
});
