import { Module } from '@nestjs/common';
import { S3Client } from '@aws-sdk/client-s3';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { Clock } from '../../core/clock/clock';
import type { AppConfig } from '../../core/config/config.schema';
import { OBJECT_STORAGE } from './storage.tokens';
import { LocalDiskStorage } from './local-disk-storage';
import { StorageController } from './storage.controller';
import { S3Storage } from './s3-storage';

@Module({
  controllers: [StorageController],
  providers: [
    {
      provide: LocalDiskStorage,
      inject: [APP_CONFIG, Clock],
      useFactory: (config: AppConfig, clock: Clock) => {
        if (config.STORAGE_DRIVER !== 'local') return null;
        return new LocalDiskStorage({
          root: config.LOCAL_STORAGE_ROOT!,
          signingSecret: config.STORAGE_SIGNING_SECRET!,
          clock,
          baseUrl: config.STORAGE_PUBLIC_BASE_URL!,
        });
      },
    },
    {
      provide: OBJECT_STORAGE,
      inject: [APP_CONFIG, Clock, LocalDiskStorage],
      useFactory: (config: AppConfig, clock: Clock, local: LocalDiskStorage | null) => {
        if (local) return local;
        if (config.STORAGE_DRIVER !== 's3' || !config.S3_BUCKET || !config.S3_REGION)
          throw new Error('S3 storage requires S3_BUCKET and S3_REGION');
        const client = new S3Client({
          region: config.S3_REGION,
          requestChecksumCalculation: 'WHEN_REQUIRED',
        });
        return new S3Storage(client, config.S3_BUCKET, clock);
      },
    },
  ],
  exports: [OBJECT_STORAGE, LocalDiskStorage],
})
export class StorageModule {}
