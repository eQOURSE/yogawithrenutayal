import { createHash } from 'node:crypto';
import { ObjectId } from 'mongodb';

export function canonicalize(value: unknown): string {
  const normalize = (current: unknown): unknown => {
    if (current instanceof Date) return current.toISOString();
    if (current instanceof ObjectId) return current.toHexString();
    if (Array.isArray(current)) return current.map(normalize);
    if (current && typeof current === 'object') {
      return Object.fromEntries(
        Object.keys(current as Record<string, unknown>)
          .sort()
          .flatMap((key) => {
            const nested = normalize((current as Record<string, unknown>)[key]);
            return nested === undefined ? [] : [[key, nested]];
          }),
      );
    }
    return current;
  };
  return JSON.stringify(normalize(value));
}

export function computeHash(event: Record<string, unknown>): string {
  return createHash('sha256')
    .update(`${String(event.prevHash)}\n${canonicalize(event)}`)
    .digest('hex');
}
