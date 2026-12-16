import { errorName, formatCliFailure } from './cli-error';

describe('CLI error reporting', () => {
  it('reports the error name without exposing the message', () => {
    const error = new TypeError('secret connection details');
    expect(errorName(error)).toBe('TypeError');
    expect(formatCliFailure('Migration failed', error)).toBe('Migration failed (TypeError)\n');
    expect(formatCliFailure('Migration failed', 'bad')).toBe('Migration failed (UnknownError)\n');
  });
});
