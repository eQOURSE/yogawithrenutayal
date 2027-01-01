import { HttpStatus } from '@nestjs/common';

/**
 * Domain error with a stable, client-facing code. Thrown from services; the global
 * filter turns it into `{ error: { code, message, details? } }`. Never put PII or
 * secrets in `message` or `details`.
 */
export class AppError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly status: HttpStatus = HttpStatus.BAD_REQUEST,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}
