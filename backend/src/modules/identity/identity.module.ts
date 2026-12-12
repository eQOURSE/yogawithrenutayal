import { Module } from '@nestjs/common';
import { Clock } from '../../core/clock/clock';
import { APP_CONFIG } from '../../core/config/config.tokens';
import type { AppConfig } from '../../core/config/config.schema';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import { FreshAuthPolicy } from './fresh-auth.policy';
import { IdentityService } from './identity.service';
import { IdentityVerifier } from './identity-verifier';
import { FirebaseAuthClient, FirebaseAuthClientImpl } from '../../platform/firebase/firebase-auth-client';
import { FirebaseIdentityVerifier } from '../../platform/firebase/firebase-identity-verifier';
import { TokenReplayGuard } from './token-replay.guard';

@Module({
  providers: [
    { provide: FirebaseAuthClient, useClass: FirebaseAuthClientImpl },
    {
      provide: IdentityVerifier,
      inject: [FirebaseAuthClient, APP_CONFIG],
      useFactory: (client: FirebaseAuthClient, config: AppConfig) =>
        new FirebaseIdentityVerifier(client, Boolean(config.FIREBASE_CREDENTIALS_JSON)),
    },
    {
      provide: FreshAuthPolicy,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) => new FreshAuthPolicy(config.AUTH_FRESHNESS_SECONDS),
    },
    {
      provide: TokenReplayGuard,
      inject: [MONGO_DB, Clock],
      useFactory: (db: ConstructorParameters<typeof TokenReplayGuard>[0], clock: Clock) =>
        new TokenReplayGuard(db, clock),
    },
    IdentityService,
  ],
  exports: [IdentityVerifier, IdentityService],
})
export class IdentityModule {}
