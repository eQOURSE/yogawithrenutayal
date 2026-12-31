import { Module } from '@nestjs/common';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { Clock } from '../../core/clock/clock';
import type { AppConfig } from '../../core/config/config.schema';
import { OBJECT_STORAGE } from './storage.tokens';
import { LocalDiskStorage } from './local-disk-storage';
import { StorageController } from './storage.controller';

@Module({
  controllers: [StorageController],
  providers: [
    {
      provide: LocalDiskStorage,
      inject: [APP_CONFIG, Clock],
      useFactory: (config: AppConfig, clock: Clock) => {
        if (config.STORAGE_DRIVER !== 'local') throw new Error('S3 adapter not implemented yet');
        return new LocalDiskStorage({
          root: config.LOCAL_STORAGE_ROOT!,
          signingSecret: config.STORAGE_SIGNING_SECRET!,
          clock,
          baseUrl: config.STORAGE_PUBLIC_BASE_URL!,
        });
      },
    },
    { provide: OBJECT_STORAGE, useExisting: LocalDiskStorage },
  ],
  exports: [OBJECT_STORAGE, LocalDiskStorage],
})
export class StorageModule {}
