import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { mkdir, open, readFile, readdir, rename, rm, stat, unlink, writeFile } from 'node:fs/promises';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { Readable } from 'node:stream';
import { Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { Clock, SystemClock } from '../../core/clock/clock';
import type { ObjectStorage } from './object-storage';

const KEY = /^[a-z0-9]+(?:\/[a-z0-9_-]+)*(?:\.[a-z0-9]+)?$/;
const LINK_PATH = '/v1/storage/local/';
type LinkOperation = 'put' | 'get';
interface LinkPayload {
  operation: LinkOperation;
  key: string;
  uploadId?: string;
  partNumber?: number;
  maxBytes: number;
  expiresAt: number;
  contentType?: string;
}
export interface LocalStorageOptions {
  root: string;
  signingSecret: string;
  clock?: Clock;
  baseUrl?: string;
}

export function validateStorageKey(key: string): void {
  if (!KEY.test(key) || key.includes('..')) throw new Error('Invalid storage key');
}

function validateStoragePrefix(prefix: string): void {
  if (!prefix.endsWith('/') || prefix.length < 2) throw new Error('Invalid storage prefix');
  validateStorageKey(prefix.slice(0, -1));
}

function encode(value: unknown): string {
  return Buffer.from(JSON.stringify(value)).toString('base64url');
}
function decode(value: string): LinkPayload {
  return JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as LinkPayload;
}

export class LocalDiskStorage implements ObjectStorage {
  private readonly root: string;
  private readonly secret: Buffer;
  private readonly now: () => Date;
  private readonly baseUrl: string;

  constructor(options: LocalStorageOptions) {
    if (!isAbsolute(options.root)) throw new Error('LOCAL_STORAGE_ROOT must be absolute');
    if (options.signingSecret.length < 32)
      throw new Error('STORAGE_SIGNING_SECRET must be at least 32 characters');
    this.root = resolve(options.root);
    this.secret = Buffer.from(options.signingSecret);
    this.now = options.clock ? () => options.clock!.now() : () => new SystemClock().now();
    this.baseUrl = options.baseUrl ?? 'http://127.0.0.1:3000';
  }

  private path(key: string): string {
    validateStorageKey(key);
    const path = resolve(this.root, key);
    const fromRoot = relative(this.root, path);
    if (fromRoot === '' || fromRoot.startsWith('..') || isAbsolute(fromRoot))
      throw new Error('Invalid storage key');
    return path;
  }

  private uploadPath(uploadId: string): string {
    if (!/^[a-f0-9]{32}$/.test(uploadId)) throw new Error('Invalid upload id');
    return join(this.root, '.uploads', uploadId);
  }

  private token(payload: LinkPayload): string {
    const body = encode(payload);
    const sig = createHmac('sha256', this.secret).update(body).digest('base64url');
    return `${body}.${sig}`;
  }

  private link(payload: LinkPayload): { url: string; expiresAt: Date } {
    const token = this.token(payload);
    return { url: `${this.baseUrl}${LINK_PATH}${token}`, expiresAt: new Date(payload.expiresAt) };
  }

  verifyToken(token: string, operation: LinkOperation): LinkPayload {
    const [body, signature] = token.split('.');
    if (!body || !signature) throw new Error('Invalid storage link');
    const expected = createHmac('sha256', this.secret).update(body).digest();
    const actual = Buffer.from(signature, 'base64url');
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
      throw new Error('Invalid storage link');
    const payload = decode(body);
    validateStorageKey(payload.key);
    if (payload.operation !== operation || payload.expiresAt <= this.now().getTime())
      throw new Error('Invalid storage link');
    return payload;
  }

  async startMultipartUpload(key: string, contentType: string): Promise<{ uploadId: string }> {
    this.path(key);
    const uploadId = randomBytes(16).toString('hex');
    const folder = this.uploadPath(uploadId);
    await mkdir(join(folder, 'parts'), { recursive: true });
    await writeFile(join(folder, 'meta.json'), JSON.stringify({ key, contentType }));
    return { uploadId };
  }

  signUploadPart(
    key: string,
    uploadId: string,
    partNumber: number,
    maxBytes: number,
    expiresInSeconds: number,
  ) {
    this.path(key);
    this.uploadPath(uploadId);
    if (!Number.isInteger(partNumber) || partNumber < 1 || !Number.isFinite(maxBytes) || maxBytes < 1)
      throw new Error('Invalid upload part');
    const expiresAt = this.now().getTime() + Math.max(0, expiresInSeconds) * 1000;
    return Promise.resolve(this.link({ operation: 'put', key, uploadId, partNumber, maxBytes, expiresAt }));
  }

  async listUploadedParts(key: string, uploadId: string) {
    this.path(key);
    const folder = this.uploadPath(uploadId);
    const names = await readdir(join(folder, 'parts')).catch(() => {
      throw new Error('Multipart upload not found');
    });
    const result: { partNumber: number; etag: string; size: number }[] = [];
    for (const name of names.filter((item) => /^\d+\.part$/.test(item))) {
      const partNumber = Number(name.slice(0, -5));
      const metadata = JSON.parse(
        await readFile(join(folder, 'parts', `${partNumber}.part.meta`), 'utf8'),
      ) as {
        etag: string;
        size: number;
      };
      result.push({ partNumber, etag: metadata.etag, size: metadata.size });
    }
    return result.sort((a, b) => a.partNumber - b.partNumber);
  }

  async completeMultipartUpload(
    key: string,
    uploadId: string,
    parts: { partNumber: number; etag: string }[],
  ) {
    const target = this.path(key);
    const folder = this.uploadPath(uploadId);
    const temp = `${target}.${uploadId}.tmp`;
    const uploadMetadata = JSON.parse(await readFile(join(folder, 'meta.json'), 'utf8')) as {
      contentType: string;
    };
    await mkdir(join(target, '..'), { recursive: true });
    const output = await open(temp, 'w');
    try {
      for (const part of [...parts].sort((a, b) => a.partNumber - b.partNumber)) {
        const file = join(folder, 'parts', `${part.partNumber}.part`);
        const metadata = JSON.parse(await readFile(`${file}.meta`, 'utf8')) as { etag: string; size: number };
        if (metadata.etag !== part.etag) throw new Error('Invalid multipart etag');
        const data = await readFile(file);
        await output.write(data);
      }
    } finally {
      await output.close();
    }
    const size = (await stat(temp)).size;
    await rename(temp, target);
    await rm(folder, { recursive: true, force: true });
    await writeFile(`${target}.meta`, JSON.stringify({ contentType: uploadMetadata.contentType }));
    return { size };
  }

  async abortMultipartUpload(key: string, uploadId: string): Promise<void> {
    this.path(key);
    await rm(this.uploadPath(uploadId), { recursive: true, force: true });
  }

  signPutObject(key: string, contentType: string, maxBytes: number, expiresInSeconds: number) {
    this.path(key);
    const expiresAt = this.now().getTime() + Math.max(0, expiresInSeconds) * 1000;
    return Promise.resolve(this.link({ operation: 'put', key, maxBytes, expiresAt, contentType }));
  }

  async putSignedObject(token: string, body: NodeJS.ReadableStream): Promise<{ etag: string; size: number }> {
    const payload = this.verifyToken(token, 'put');
    const destination = payload.uploadId
      ? join(this.uploadPath(payload.uploadId), 'parts', `${payload.partNumber}.part`)
      : this.path(payload.key);
    await mkdir(join(destination, '..'), { recursive: true });
    const temporary = `${destination}.partial`;
    let size = 0;
    const hasher = createHash('sha256');
    const limited = Readable.from(body).map((chunk: Buffer) => {
      size += chunk.length;
      if (size > payload.maxBytes) throw new Error('STORAGE_PAYLOAD_TOO_LARGE');
      hasher.update(chunk);
      return chunk;
    });
    try {
      await pipeline(limited, createWriteStream(temporary));
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
    await rename(temporary, destination);
    const etag = `"${hasher.digest('hex')}"`;
    if (payload.uploadId) {
      await writeFile(`${destination}.meta`, JSON.stringify({ etag, size }));
    } else {
      await writeFile(
        `${destination}.meta`,
        JSON.stringify({ contentType: payload.contentType ?? 'application/octet-stream' }),
      );
    }
    return { etag, size };
  }

  async headObject(key: string) {
    const file = this.path(key);
    try {
      return { size: (await stat(file)).size };
    } catch {
      return null;
    }
  }
  async readRange(key: string, start: number, endInclusive: number): Promise<Buffer> {
    const file = this.path(key);
    const handle = await open(file, 'r');
    try {
      const length = endInclusive - start + 1;
      const buffer = Buffer.alloc(length);
      const result = await handle.read(buffer, 0, length, start);
      return buffer.subarray(0, result.bytesRead);
    } finally {
      await handle.close();
    }
  }
  signGetObject(key: string, expiresInSeconds: number) {
    this.path(key);
    return Promise.resolve(
      this.link({
        operation: 'get',
        key,
        maxBytes: 0,
        expiresAt: this.now().getTime() + Math.max(0, expiresInSeconds) * 1000,
      }),
    );
  }
  async deleteObject(key: string): Promise<void> {
    const file = this.path(key);
    await unlink(file).catch(() => undefined);
    await unlink(`${file}.meta`).catch(() => undefined);
  }

  async putObject(key: string, body: NodeJS.ReadableStream, contentType: string): Promise<{ size: number }> {
    const destination = this.path(key);
    await mkdir(dirname(destination), { recursive: true });
    const temporary = `${destination}.${randomBytes(16).toString('hex')}.partial`;
    let size = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(null, chunk);
      },
    });
    try {
      await pipeline(Readable.from(body).pipe(counter), createWriteStream(temporary));
      await rename(temporary, destination);
      await writeFile(`${destination}.meta`, JSON.stringify({ contentType }));
      return { size };
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async downloadToFile(key: string, filePath: string): Promise<{ size: number }> {
    const source = this.path(key);
    const temporary = `${filePath}.${randomBytes(16).toString('hex')}.partial`;
    await mkdir(dirname(filePath), { recursive: true });
    let size = 0;
    const counter = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        size += chunk.length;
        callback(null, chunk);
      },
    });
    try {
      await pipeline(createReadStream(source), counter, createWriteStream(temporary));
      await rename(temporary, filePath);
      return { size };
    } catch (error) {
      await rm(temporary, { force: true });
      throw error;
    }
  }

  async listKeys(prefix: string): Promise<string[]> {
    validateStoragePrefix(prefix);
    const directory = this.path(prefix.slice(0, -1));
    const keys: string[] = [];
    const walk = async (current: string): Promise<void> => {
      const entries = await readdir(current, { withFileTypes: true }).catch(
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return [];
          throw error;
        },
      );
      for (const entry of entries) {
        const absolute = join(current, entry.name);
        if (entry.isDirectory()) await walk(absolute);
        else if (entry.isFile() && !entry.name.endsWith('.meta')) {
          keys.push(relative(this.root, absolute).split(sep).join('/'));
        }
      }
    };
    await walk(directory);
    return keys.sort();
  }

  async deletePrefix(prefix: string): Promise<number> {
    const keys = await this.listKeys(prefix);
    for (const key of keys) await this.deleteObject(key);
    return keys.length;
  }

  async readMetadata(key: string): Promise<{ contentType: string }> {
    try {
      return JSON.parse(await readFile(`${this.path(key)}.meta`, 'utf8')) as { contentType: string };
    } catch {
      return { contentType: 'application/octet-stream' };
    }
  }

  async prepareSignedRead(token: string) {
    const payload = this.verifyToken(token, 'get');
    const file = this.path(payload.key);
    const info = await stat(file).catch(() => null);
    if (!info) throw new Error('Not found');
    const metadata = await this.readMetadata(payload.key);
    return {
      size: info.size,
      contentType: metadata.contentType,
      stream: (start?: number, end?: number) => createReadStream(file, { start, end }),
    };
  }
  async readSignedObject(token: string, start?: number, end?: number) {
    const payload = this.verifyToken(token, 'get');
    const info = await this.headObject(payload.key);
    if (!info) throw new Error('Not found');
    return {
      payload,
      info,
      data: await this.readRange(payload.key, start ?? 0, end ?? info.size - 1),
      metadata: await this.readMetadata(payload.key),
    };
  }
}
