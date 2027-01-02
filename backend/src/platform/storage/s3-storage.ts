import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  HeadObjectCommand,
  ListPartsCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
  UploadPartCommand,
  paginateListObjectsV2,
} from '@aws-sdk/client-s3';
import { Upload } from '@aws-sdk/lib-storage';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { mkdir, rename, rm, stat } from 'node:fs/promises';
import { dirname } from 'node:path';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { Clock } from '../../core/clock/clock';
import type { ObjectStorage } from './object-storage';
import { validateStorageKey, validateStoragePrefix } from './storage-key';

export class S3Storage implements ObjectStorage {
  constructor(
    private readonly client: S3Client,
    private readonly bucket: string,
    private readonly clock: Clock,
  ) {}

  private object(key: string) {
    validateStorageKey(key);
    return { Bucket: this.bucket, Key: key };
  }

  private async sign(
    presign: (options: NonNullable<Parameters<typeof getSignedUrl>[2]>) => Promise<string>,
    expiresIn: number,
    headers: string[] = [],
  ) {
    if (!Number.isInteger(expiresIn) || expiresIn < 1 || expiresIn > 604800)
      throw new Error('Invalid storage expiry');
    const signingDate = this.clock.now();
    const url = await presign({
      expiresIn,
      signingDate,
      signableHeaders: new Set(headers),
    });
    return { url, expiresAt: new Date(signingDate.getTime() + expiresIn * 1000) };
  }

  async startMultipartUpload(key: string, contentType: string) {
    const result = await this.client.send(
      new CreateMultipartUploadCommand({ ...this.object(key), ContentType: contentType }),
    );
    if (!result.UploadId) throw new Error('S3 did not return an upload ID');
    return { uploadId: result.UploadId };
  }

  async signUploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    maxBytes: number,
    expiresIn: number,
  ) {
    if (!uploadId || !Number.isInteger(partNumber) || partNumber < 1 || partNumber > 10000)
      throw new Error('Invalid upload part');
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid upload length');
    return this.sign(
      (options) =>
        getSignedUrl(
          this.client,
          new UploadPartCommand({
            ...this.object(key),
            UploadId: uploadId,
            PartNumber: partNumber,
            ContentLength: maxBytes,
          }),
          options,
        ),
      expiresIn,
      ['content-length'],
    );
  }

  async listUploadedParts(key: string, uploadId: string) {
    const parts: { partNumber: number; etag: string; size: number }[] = [];
    const object = this.object(key);
    let marker: string | undefined;
    for (;;) {
      const page = await this.client.send(
        new ListPartsCommand({ ...object, UploadId: uploadId, PartNumberMarker: marker }),
      );
      for (const part of page.Parts ?? []) {
        if (part.PartNumber === undefined || part.Size === undefined || !part.ETag)
          throw new Error('S3 returned incomplete part metadata');
        parts.push({ partNumber: part.PartNumber, etag: part.ETag, size: part.Size });
      }
      if (!page.IsTruncated) return parts;
      if (!page.NextPartNumberMarker || page.NextPartNumberMarker === marker)
        throw new Error('S3 did not advance the multipart listing');
      marker = page.NextPartNumberMarker;
    }
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: { partNumber: number; etag: string }[],
  ) {
    const object = this.object(key);
    const completed = [...parts]
      .sort((left, right) => left.partNumber - right.partNumber)
      .map(({ partNumber, etag }) => ({
        PartNumber: partNumber,
        ETag: etag.startsWith('"') ? etag : '"' + etag + '"',
      }));
    try {
      await this.client.send(
        new CompleteMultipartUploadCommand({
          ...object,
          UploadId: uploadId,
          MultipartUpload: { Parts: completed },
        }),
      );
    } catch (error) {
      if (!(error instanceof S3ServiceException) || error.name !== 'NoSuchUpload') throw error;
      // Each upload session has its own object key. A completed object permits a safe retry.
      const existing = await this.headObject(key);
      if (existing) return existing;
      throw error;
    }
    const info = await this.headObject(key);
    if (!info) throw new Error('Completed S3 object is missing');
    return info;
  }

  async abortMultipartUpload(key: string, uploadId: string) {
    try {
      await this.client.send(new AbortMultipartUploadCommand({ ...this.object(key), UploadId: uploadId }));
    } catch (error) {
      if (!(error instanceof S3ServiceException) || error.name !== 'NoSuchUpload') throw error;
    }
  }

  async signPutObject(key: string, contentType: string, maxBytes: number, expiresIn: number) {
    if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) throw new Error('Invalid upload length');
    return this.sign(
      (options) =>
        getSignedUrl(
          this.client,
          new PutObjectCommand({ ...this.object(key), ContentType: contentType, ContentLength: maxBytes }),
          options,
        ),
      expiresIn,
      ['content-type', 'content-length'],
    );
  }

  async headObject(key: string) {
    try {
      const info = await this.client.send(new HeadObjectCommand(this.object(key)));
      if (info.ContentLength === undefined) throw new Error('S3 did not return an object length');
      return { size: info.ContentLength };
    } catch (error) {
      if (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404) return null;
      throw error;
    }
  }

  async readRange(key: string, start: number, endInclusive: number) {
    if (
      !Number.isSafeInteger(start) ||
      !Number.isSafeInteger(endInclusive) ||
      start < 0 ||
      endInclusive < start
    )
      throw new Error('Invalid storage range');
    const result = await this.client.send(
      new GetObjectCommand({ ...this.object(key), Range: `bytes=${start}-${endInclusive}` }),
    );
    if (!result.Body) throw new Error('S3 did not return an object body');
    return Buffer.from(await result.Body.transformToByteArray());
  }

  async signGetObject(key: string, expiresIn: number) {
    return this.sign(
      (options) => getSignedUrl(this.client, new GetObjectCommand(this.object(key)), options),
      expiresIn,
    );
  }

  async deleteObject(key: string) {
    await this.client.send(new DeleteObjectCommand(this.object(key)));
  }

  async putObject(key: string, body: NodeJS.ReadableStream, contentType: string) {
    const object = this.object(key);
    let size = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(null, chunk);
      },
    });
    const upload = new Upload({
      client: this.client,
      params: { ...object, ContentType: contentType, Body: counter },
      queueSize: 2,
    });
    const stream = pipeline(Readable.from(body), counter);
    try {
      await Promise.all([stream, upload.done()]);
      return { size };
    } catch (error) {
      counter.destroy();
      await upload.abort();
      throw error;
    }
  }

  async downloadToFile(key: string, filePath: string) {
    const object = this.object(key);
    const temporary = `${filePath}.${randomUUID()}.partial`;
    await mkdir(dirname(filePath), { recursive: true });
    const { Body } = await this.client.send(new GetObjectCommand(object));
    if (!(Body instanceof Readable)) throw new Error('S3 did not return a readable object');
    try {
      await pipeline(Body, createWriteStream(temporary));
      const { size } = await stat(temporary);
      await rename(temporary, filePath);
      return { size };
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async listKeys(prefix: string) {
    validateStoragePrefix(prefix);
    const keys: string[] = [];
    for await (const page of paginateListObjectsV2(
      { client: this.client },
      { Bucket: this.bucket, Prefix: prefix },
    )) {
      for (const entry of page.Contents ?? []) {
        if (entry.Key) keys.push(entry.Key);
      }
    }
    return keys.sort();
  }

  async deletePrefix(prefix: string) {
    const keys = await this.listKeys(prefix);
    for (let offset = 0; offset < keys.length; offset += 1000) {
      const result = await this.client.send(
        new DeleteObjectsCommand({
          Bucket: this.bucket,
          Delete: { Quiet: true, Objects: keys.slice(offset, offset + 1000).map((Key) => ({ Key })) },
        }),
      );
      if (result.Errors?.length) throw new Error('S3 object deletion failed');
    }
    return keys.length;
  }
}
