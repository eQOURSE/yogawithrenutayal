import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { ZodSerializationException, ZodValidationException } from 'nestjs-zod';
import { ZodError } from 'zod';
import { AppError, ErrorBody } from './app-error';

const STATUS_CODES: Partial<Record<number, string>> = {
  [HttpStatus.BAD_REQUEST]: 'BAD_REQUEST',
  [HttpStatus.UNAUTHORIZED]: 'UNAUTHENTICATED',
  [HttpStatus.FORBIDDEN]: 'FORBIDDEN',
  [HttpStatus.NOT_FOUND]: 'NOT_FOUND',
  [HttpStatus.METHOD_NOT_ALLOWED]: 'METHOD_NOT_ALLOWED',
  [HttpStatus.CONFLICT]: 'CONFLICT',
  [HttpStatus.PAYLOAD_TOO_LARGE]: 'PAYLOAD_TOO_LARGE',
  [HttpStatus.UNSUPPORTED_MEDIA_TYPE]: 'UNSUPPORTED_MEDIA_TYPE',
  [HttpStatus.TOO_MANY_REQUESTS]: 'RATE_LIMITED',
  [HttpStatus.SERVICE_UNAVAILABLE]: 'SERVICE_UNAVAILABLE',
};

/** Errors raised by express middleware (body-parser) before routing. */
interface MiddlewareError {
  status?: number;
  statusCode?: number;
  type?: string;
  expose?: boolean;
}

function isMiddlewareError(value: unknown): value is MiddlewareError & Error {
  return value instanceof Error && ('status' in value || 'statusCode' in value) && 'type' in value;
}

export function toErrorResponse(exception: unknown): { status: number; body: ErrorBody } {
  if (exception instanceof AppError) {
    const error: ErrorBody['error'] = { code: exception.code, message: exception.message };
    if (exception.details !== undefined) error.details = exception.details;
    return { status: exception.status, body: { error } };
  }

  if (exception instanceof ZodValidationException) {
    const zodError = exception.getZodError();
    const details =
      zodError instanceof ZodError
        ? zodError.issues.map((issue) => ({
            path: issue.path.map(String),
            code: issue.code,
            message: issue.message,
          }))
        : [];
    return {
      status: HttpStatus.BAD_REQUEST,
      body: { error: { code: 'VALIDATION_FAILED', message: 'Request validation failed', details } },
    };
  }

  if (isMiddlewareError(exception)) {
    const status = exception.status ?? exception.statusCode ?? HttpStatus.BAD_REQUEST;
    if (exception.type === 'entity.parse.failed') {
      return {
        status,
        body: { error: { code: 'MALFORMED_REQUEST', message: 'Request body is not valid JSON' } },
      };
    }
    if (exception.type === 'entity.too.large') {
      return { status, body: { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large' } } };
    }
    if (status < 500) {
      return {
        status,
        body: { error: { code: STATUS_CODES[status] ?? 'BAD_REQUEST', message: 'Bad request' } },
      };
    }
  }

  if (exception instanceof HttpException && !(exception instanceof ZodSerializationException)) {
    const status = exception.getStatus();
    if (status < 500) {
      return {
        status,
        body: { error: { code: STATUS_CODES[status] ?? 'HTTP_ERROR', message: exception.message } },
      };
    }
  }

  return {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    body: { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } },
  };
}

/** Produces `{ error: { code, message, details? } }` for every failure. Hides 5xx internals. */
@Catch()
export class GlobalExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger('Exceptions');

  catch(exception: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = toErrorResponse(exception);
    if (status >= 500) {
      const err = exception instanceof Error ? exception : new Error('Non-error thrown');
      this.logger.error({ err: { name: err.name, stack: err.stack } }, 'Unhandled exception');
    }
    if (res.headersSent) return;
    res.status(status).json(body);
  }
}
