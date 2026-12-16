export function errorName(error: unknown): string {
  return error instanceof Error ? error.name : 'UnknownError';
}

export function formatCliFailure(prefix: string, error: unknown): string {
  return `${prefix} (${errorName(error)})\n`;
}
