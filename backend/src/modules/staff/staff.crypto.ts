import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export function hashStaffSessionToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}

export function createStaffSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function createCsrfToken(secret: string, sessionIdHash: string): string {
  return createHmac('sha256', secret).update(sessionIdHash, 'utf8').digest('base64url');
}

export function safeEqualText(expected: string, actual: string): boolean {
  const a = Buffer.from(expected);
  const b = Buffer.from(actual);
  return a.length === b.length && timingSafeEqual(a, b);
}
