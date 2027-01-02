import { Inject, Injectable } from '@nestjs/common';
import { ClientSession, MongoClient } from 'mongodb';
import { MONGO_CLIENT } from './mongo.tokens';

/**
 * Runs writes that must commit together in one MongoDB transaction. The driver retries
 * the callback on transient errors, so callbacks must only perform database work
 * through the given session; external effects (Paytm, FCM, S3) belong in jobs that
 * are enqueued inside the transaction.
 */
@Injectable()
export class TransactionRunner {
  constructor(@Inject(MONGO_CLIENT) private readonly client: MongoClient) {}

  run<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.client.withSession((session) =>
      session.withTransaction(() => fn(session), {
        readConcern: { level: 'snapshot' },
        writeConcern: { w: 'majority' },
        readPreference: 'primary',
      }),
    );
  }
}
