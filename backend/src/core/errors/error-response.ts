import { applyDecorators } from '@nestjs/common';
import { ApiResponse, type ApiResponseOptions } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.string().describe('Stable, machine-readable error code, e.g. NOT_READY'),
      message: z.string().describe('Human-readable message. Never contains request input or secrets.'),
      details: z.unknown().optional().describe('Optional structured details'),
    }),
  })
  .meta({ id: 'ErrorResponse' });

export class ErrorResponseDto extends createZodDto(ErrorResponseSchema) {}

export function ApiErrorResponses(...responses: ApiResponseOptions[]) {
  return applyDecorators(
    ...responses.map((response) => ApiResponse({ ...response, type: ErrorResponseDto })),
  );
}
