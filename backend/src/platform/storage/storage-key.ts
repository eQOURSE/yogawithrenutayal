const KEY = /^[a-z0-9]+(?:\/[a-z0-9_-]+)*(?:\.[a-z0-9]+)?$/;

export function validateStorageKey(key: string): void {
  if (!KEY.test(key) || key.includes('..')) throw new Error('Invalid storage key');
}

export function validateStoragePrefix(prefix: string): void {
  if (!prefix.endsWith('/') || prefix.length < 2) throw new Error('Invalid storage prefix');
  validateStorageKey(prefix.slice(0, -1));
}
