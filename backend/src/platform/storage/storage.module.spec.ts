import { Module } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { FixedClock, Clock } from '../../core/clock/clock';
import type { AppConfig } from '../../core/config/config.schema';
import { APP_CONFIG } from '../../core/config/config.tokens';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import { S3Storage } from './s3-storage';
import { StorageController } from './storage.controller';
import { StorageModule } from './storage.module';
import { OBJECT_STORAGE } from './storage.tokens';

@Module({})
class TestConfigurationModule {}

const createModule = (config: Partial<AppConfig>) =>
  Test.createTestingModule({
    imports: [
      {
        module: TestConfigurationModule,
        global: true,
        providers: [
          { provide: APP_CONFIG, useValue: config },
          { provide: Clock, useValue: new FixedClock('2026-12-01') },
          { provide: MONGO_DB, useValue: {} },
        ],
        exports: [APP_CONFIG, Clock, MONGO_DB],
      },
      StorageModule,
    ],
  }).compile();

describe('FR-100 storage provider wiring', () => {
  it('starts with private S3 and returns 404 for local storage URLs', async () => {
    const module = await createModule({
      STORAGE_DRIVER: 's3',
      S3_BUCKET: 'yoga-test',
      S3_REGION: 'ap-south-1',
    });
    try {
      expect(module.get(OBJECT_STORAGE)).toBeInstanceOf(S3Storage);
      const controller = module.get(StorageController);
      await expect(controller.get('token', {} as never, {} as never)).rejects.toMatchObject({ status: 404 });
      await expect(controller.put('token', {} as never, {} as never)).rejects.toMatchObject({ status: 404 });
    } finally {
      await module.close();
    }
  });

  it.each([{}, { STORAGE_DRIVER: 's3' }, { STORAGE_DRIVER: 's3', S3_BUCKET: 'yoga-test' }] as const)(
    'fails clearly when S3 wiring is incomplete (%j)',
    async (config) => {
      await expect(createModule(config)).rejects.toThrow('S3 storage requires S3_BUCKET and S3_REGION');
    },
  );
});
