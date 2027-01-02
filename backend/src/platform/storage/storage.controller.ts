import { Controller, Get, Inject, Param, Put, Req, Res, UseGuards } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppError } from '../../core/errors/app-error';
import { PublicRoute } from '../../modules/access/access.decorators';
import { LocalDiskStorage } from './local-disk-storage';
import { RateLimit, RateLimitGuard } from '../../core/http/rate-limit/rate-limit';

@Controller('storage/local')
@ApiExcludeController()
export class StorageController {
  constructor(@Inject(LocalDiskStorage) private readonly storage: LocalDiskStorage | null) {}

  @Put(':token')
  @PublicRoute()
  @RateLimit({ name: 'storage-local', limit: 600, windowSeconds: 60 })
  @UseGuards(RateLimitGuard)
  async put(@Param('token') token: string, @Req() request: Request, @Res() response: Response) {
    if (!this.storage) throw new AppError('NOT_FOUND', 'Storage endpoint not found', 404);
    try {
      const result = await this.storage.putSignedObject(token, request);
      response.setHeader('ETag', result.etag);
      return response.status(200).end();
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && error.message === 'STORAGE_PAYLOAD_TOO_LARGE') {
        throw new AppError('STORAGE_PAYLOAD_TOO_LARGE', 'Storage payload is too large', 413);
      }
      throw new AppError('STORAGE_LINK_INVALID', 'Storage link is invalid', 403);
    }
  }

  @Get(':token')
  @PublicRoute()
  @RateLimit({ name: 'storage-local', limit: 600, windowSeconds: 60 })
  @UseGuards(RateLimitGuard)
  async get(@Param('token') token: string, @Req() request: Request, @Res() response: Response) {
    if (!this.storage) throw new AppError('NOT_FOUND', 'Storage endpoint not found', 404);
    try {
      const prepared = await this.storage.prepareSignedRead(token);
      const range = parseRange(request.headers.range, prepared.size);
      const start = range?.start;
      const end = range?.end ?? prepared.size - 1;
      response.setHeader('Content-Type', prepared.contentType);
      response.setHeader('Content-Length', range ? range.end - range.start + 1 : prepared.size);
      response.setHeader('Accept-Ranges', 'bytes');
      if (range) response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${prepared.size}`);
      response.status(range ? 206 : 200);
      prepared.stream(start, end).pipe(response);
      return response;
    } catch (error) {
      if (error instanceof AppError) throw error;
      if (error instanceof Error && error.message === 'Not found')
        throw new AppError('NOT_FOUND', 'Storage object not found', 404);
      throw new AppError('STORAGE_LINK_INVALID', 'Storage link is invalid', 403);
    }
  }
}

function parseRange(value: string | undefined, size: number): { start: number; end: number } | null {
  if (!value) return null;
  const match = /^bytes=(\d+)-(\d*)$/.exec(value);
  if (!match) throw new AppError('RANGE_INVALID', 'Invalid range', 416);
  const start = Number(match[1]);
  const end = match[2] ? Number(match[2]) : size - 1;
  if (start >= size || end < start) throw new AppError('RANGE_INVALID', 'Invalid range', 416);
  return { start, end: Math.min(end, size - 1) };
}
