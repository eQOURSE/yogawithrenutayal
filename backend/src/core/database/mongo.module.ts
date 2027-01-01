import { Global, Inject, Injectable, Module, OnApplicationShutdown } from '@nestjs/common';
import { Db, MongoClient } from 'mongodb';
import type { AppConfig } from '../config/config.schema';
import { APP_CONFIG } from '../config/config.tokens';
import { createMongoClient } from './mongo-client';
import { MONGO_CLIENT, MONGO_DB } from './mongo.tokens';
import { TransactionRunner } from './transaction-runner';

@Injectable()
class MongoLifecycle implements OnApplicationShutdown {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  async onApplicationShutdown(): Promise<void> {
    await this.client.close();
  }
}

/** Shared MongoClient, application Db and TransactionRunner for one process. */
@Global()
@Module({})
export class MongoModule {
  static forProcess(appName: string) {
    return {
      module: MongoModule,
      providers: [
        {
          provide: MONGO_CLIENT,
          inject: [APP_CONFIG],
          useFactory: (config: AppConfig) => createMongoClient(config, appName),
        },
        {
          provide: MONGO_DB,
          inject: [MONGO_CLIENT, APP_CONFIG],
          useFactory: (client: MongoClient, config: AppConfig): Db => client.db(config.MONGODB_DB),
        },
        TransactionRunner,
        MongoLifecycle,
      ],
      exports: [MONGO_CLIENT, MONGO_DB, TransactionRunner],
    };
  }
}
