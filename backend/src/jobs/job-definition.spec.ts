import { z } from 'zod';
import { defineJob } from './job-definition';

describe('job definition (foundation)', () => {
  it('rejects an invalid type and attempt limits outside 1–20', () => {
    const payload = z.object({ note: z.string() });
    expect(() => defineJob({ type: 'Invalid Type', payload })).toThrow();
    const type = 'test.valid';
    for (const maxAttempts of [0, 21, 1.5]) {
      expect(() => defineJob({ type, payload, maxAttempts })).toThrow();
    }
    expect(defineJob({ type, payload }).maxAttempts).toBe(5);
    expect(defineJob({ type, payload, maxAttempts: 20 }).maxAttempts).toBe(20);
  });
});
