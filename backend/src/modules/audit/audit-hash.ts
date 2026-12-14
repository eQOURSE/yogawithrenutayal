import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';

export function canonicalize(value: unknown): string {
  return JSON.stringify(value, (_key, current) => {
    if (current instanceof Date) return current.toISOString();
    if (current instanceof ObjectId) return current.toHexString();
    if (current && typeof current === 'object' && !Array.isArray(current)) {
      return Object.fromEntries(Object.entries(current).sort(([a], [b]) => a.localeCompare(b)));
    }
    return current;
  });
}

export function computeHash(event: Record<string, unknown>): string {
  return createHash('sha256')
    .update(`${String(event.prevHash)}\n${canonicalize(event)}`)
    .digest('hex');
}
