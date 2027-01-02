import { HttpException, HttpStatus } from '@nestjs/common';
import { ZodValidationException } from 'nestjs-zod';
import { z } from 'zod';
import { AppError } from './app-error';
import { GlobalExceptionFilter, toErrorResponse } from './global-exception.filter';

describe('GlobalExceptionFilter (foundation)', () => {
  it('maps AppError with and without details', () => {
    expect(toErrorResponse(new AppError('CONFLICT', 'Already exists', HttpStatus.CONFLICT))).toEqual({
      status: 409,
      body: { error: { code: 'CONFLICT', message: 'Already exists' } },
    });
    expect(
      toErrorResponse(new AppError('NOT_READY', 'Down', HttpStatus.SERVICE_UNAVAILABLE, { mongo: 'down' })),
    ).toEqual({
      status: 503,
      body: { error: { code: 'NOT_READY', message: 'Down', details: { mongo: 'down' } } },
    });
  });

  it('maps Zod validation issues without exposing input', () => {
    const result = z.object({ name: z.string() }).safeParse({ name: 42 });
    if (result.success) throw new Error('expected a validation failure');
    expect(toErrorResponse(new ZodValidationException(result.error))).toEqual({
      status: 400,
      body: {
        error: {
          code: 'VALIDATION_FAILED',
          message: 'Request validation failed',
          details: [
            {
              path: ['name'],
              code: 'invalid_type',
              message: 'Invalid input: expected string, received number',
            },
          ],
        },
      },
    });
  });

  it.each([
    ['entity.parse.failed', 'MALFORMED_REQUEST', 'Request body is not valid JSON'],
    ['entity.too.large', 'PAYLOAD_TOO_LARGE', 'Request body is too large'],
  ])('maps middleware error %s', (type, code, message) => {
    const error = Object.assign(new Error('internal'), { status: 400, type });
    expect(toErrorResponse(error)).toEqual({ status: 400, body: { error: { code, message } } });
  });

  it('maps ordinary HTTP errors, unknown middleware errors and internal failures', () => {
    expect(toErrorResponse(new HttpException('No access', HttpStatus.FORBIDDEN))).toEqual({
      status: 403,
      body: { error: { code: 'FORBIDDEN', message: 'No access' } },
    });
    const middleware = Object.assign(new Error('bad'), { statusCode: 400, type: 'unknown' });
    expect(toErrorResponse(middleware).body.error.code).toBe('BAD_REQUEST');
    expect(toErrorResponse(new Error('secret')).body).toEqual({
      error: { code: 'INTERNAL_ERROR', message: 'Internal server error' },
    });
    expect(toErrorResponse(new HttpException('failure', 500))).toEqual({
      status: 500,
      body: { error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } },
    });
  });

  it('does not write after headers have been sent', () => {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const filter = new GlobalExceptionFilter();
    const host = {
      switchToHttp: () => ({ getResponse: () => ({ headersSent: true, status }) }),
    } as never;

    filter.catch(new AppError('BAD_REQUEST', 'bad'), host);
    expect(status).not.toHaveBeenCalled();
    expect(json).not.toHaveBeenCalled();
  });
});
