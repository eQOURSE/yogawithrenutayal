import { Controller, Get, Param, Put, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AppError } from '../../core/errors/app-error';
import { PublicRoute } from '../../modules/access/access.decorators';
import { APP_CONFIG } from '../../core/config/config.tokens';
import type { AppConfig } from '../../core/config/config.schema';
import { Inject } from '@nestjs/common';
import { LocalDiskStorage } from './local-disk-storage';

@Controller('storage/local')
@ApiExcludeController()
export class StorageController {
  constructor(
    private readonly storage: LocalDiskStorage,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  @Put(':token')
  @PublicRoute()
  async put(@Param('token') token: string, @Req() request: Request, @Res() response: Response) {
    if (this.config.STORAGE_DRIVER !== 'local')
      throw new AppError('NOT_FOUND', 'Storage route not found', 404);
    try {
      const result = await this.storage.putSignedObject(token, request);
      response.setHeader('ETag', result.etag);
      return response.status(200).end();
    } catch (error) {
      if (error instanceof Error && error.message === 'STORAGE_PAYLOAD_TOO_LARGE') {
        throw new AppError('STORAGE_PAYLOAD_TOO_LARGE', 'Storage payload is too large', 413);
      }
      throw new AppError('STORAGE_LINK_INVALID', 'Storage link is invalid', 403);
    }
  }

  @Get(':token')
  @PublicRoute()
  async get(@Param('token') token: string, @Req() request: Request, @Res() response: Response) {
    if (this.config.STORAGE_DRIVER !== 'local')
      throw new AppError('NOT_FOUND', 'Storage route not found', 404);
    try {
      const info = await this.storage.readSignedObject(token);
      const range = parseRange(request.headers.range, info.info.size);
      const data = range ? await this.storage.readSignedObject(token, range.start, range.end) : info;
      const metadata = data.metadata;
      response.setHeader('Content-Type', metadata.contentType);
      response.setHeader('Content-Length', data.data.length);
      response.setHeader('Accept-Ranges', 'bytes');
      if (range) response.setHeader('Content-Range', `bytes ${range.start}-${range.end}/${info.info.size}`);
      return response.status(range ? 206 : 200).send(data.data);
    } catch (error) {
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
