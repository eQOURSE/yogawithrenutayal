import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { Clock } from '../../core/clock/clock';
import type { AppConfig } from '../../core/config/config.schema';
import { OBJECT_STORAGE } from './storage.tokens';
import { LocalDiskStorage } from './local-disk-storage';
import { StorageController } from './storage.controller';
import type { ObjectStorage } from './object-storage';

class UnavailableStorage implements ObjectStorage {
  private unavailable(): never {
    throw new Error('S3 storage adapter is not implemented');
  }
  startMultipartUpload(): Promise<{ uploadId: string }> {
    return Promise.reject(this.unavailable());
  }
  signUploadPart(): Promise<{ url: string; expiresAt: Date }> {
    return Promise.reject(this.unavailable());
  }
  listUploadedParts(): Promise<{ partNumber: number; etag: string; size: number }[]> {
    return Promise.reject(this.unavailable());
  }
  completeMultipartUpload(): Promise<{ size: number }> {
    return Promise.reject(this.unavailable());
  }
  abortMultipartUpload(): Promise<void> {
    return Promise.reject(this.unavailable());
  }
  signPutObject(): Promise<{ url: string; expiresAt: Date }> {
    return Promise.reject(this.unavailable());
  }
  headObject(): Promise<{ size: number } | null> {
    return Promise.reject(this.unavailable());
  }
  readRange(): Promise<Buffer> {
    return Promise.reject(this.unavailable());
  }
  signGetObject(): Promise<{ url: string; expiresAt: Date }> {
    return Promise.reject(this.unavailable());
  }
  deleteObject(): Promise<void> {
    return Promise.reject(this.unavailable());
  }
}

@Module({
  controllers: [StorageController],
  providers: [
    {
      provide: LocalDiskStorage,
      inject: [APP_CONFIG, Clock],
      useFactory: (config: AppConfig, clock: Clock) => {
        if (config.STORAGE_DRIVER !== 'local') return new UnavailableStorage() as unknown as LocalDiskStorage;
        return new LocalDiskStorage({
          root: config.LOCAL_STORAGE_ROOT!,
          signingSecret: config.STORAGE_SIGNING_SECRET!,
          clock,
        });
      },
    },
    { provide: OBJECT_STORAGE, useExisting: LocalDiskStorage },
  ],
  exports: [OBJECT_STORAGE, LocalDiskStorage],
})
export class StorageModule {}
