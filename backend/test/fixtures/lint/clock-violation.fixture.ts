// Fixture for test/lint/clock-rule.spec.ts. Excluded from the normal lint run.
// Two lines below must be reported by the clock rule; the third must not.

export const wallClockMs = Date.now();
export const wallClockDate = new Date();
export const fromTimestamp = new Date(0);
