import { createHash } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { ClientSession, Db, MongoServerError } from 'mongodb';
import { Clock, SystemClock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { BaseRepository } from '../../core/database/base-repository';
import type { VerifiedIdentity } from './verified-identity';

export type TokenExchangePurpose =
  'staff-session' | 'student-session' | 'student-sensitive' | 'staff-sensitive';

interface TokenExchange {
  _id: string;
  uid: string;
  purpose: TokenExchangePurpose;
  createdAt: Date;
  expiresAt: Date;
}

@Injectable()
export class TokenReplayGuard extends BaseRepository<TokenExchange> {
  constructor(
    db: Db,
    private readonly clock: Clock = new SystemClock(),
  ) {
    super(db, 'token_exchanges');
  }

  async consume(
    idToken: string,
    identity: VerifiedIdentity,
    purpose: TokenExchangePurpose,
    session?: ClientSession,
  ): Promise<void> {
    const _id = createHash('sha256').update(idToken, 'utf8').digest('hex');
    try {
      await this.collection.insertOne(
        { _id, uid: identity.uid, purpose, createdAt: this.clock.now(), expiresAt: identity.expiresAt },
        this.opts(session),
      );
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000) {
        throw new AppError('ID_TOKEN_REPLAYED', 'ID token has already been exchanged', 409);
      }
      throw error;
    }
  }
}
