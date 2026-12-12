import { Inject, Injectable, Logger } from '@nestjs/common';
import type { App } from 'firebase-admin/app';
import type { Auth, DecodedIdToken } from 'firebase-admin/auth';
import type { AppConfig } from '../../core/config/config.schema';
import { APP_CONFIG } from '../../core/config/config.tokens';

export abstract class FirebaseAuthClient {
  abstract verifyIdToken(idToken: string, checkRevoked?: boolean): Promise<DecodedIdToken>;
}

const FIREBASE_APP_NAME = 'yoga-backend-identity';

@Injectable()
export class FirebaseAuthClientImpl extends FirebaseAuthClient {
  private auth: Auth | undefined;
  private static warnedMissingCredentials = false;
  private readonly logger = new Logger(FirebaseAuthClientImpl.name);

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    super();
    if (!config.FIREBASE_CREDENTIALS_JSON && !FirebaseAuthClientImpl.warnedMissingCredentials) {
      FirebaseAuthClientImpl.warnedMissingCredentials = true;
      this.logger.warn('Firebase credentials are absent; ID-token revocation checks are disabled');
    }
    if (config.FIREBASE_AUTH_EMULATOR_HOST) {
      this.logger.warn('Firebase Auth emulator is enabled; tokens are not signature-checked');
    }
  }

  async verifyIdToken(idToken: string, checkRevoked = false): Promise<DecodedIdToken> {
    return (await this.getAuth()).verifyIdToken(idToken, checkRevoked);
  }

  private async getAuth(): Promise<Auth> {
    if (this.auth) return this.auth;
    const [{ cert, getApps, initializeApp }, { getAuth }] = await Promise.all([
      import('firebase-admin/app'),
      import('firebase-admin/auth'),
    ]);
    const existing = getApps().find((app) => app.name === FIREBASE_APP_NAME);
    const app = existing ?? this.createApp(initializeApp, cert);
    this.auth = getAuth(app);
    return this.auth;
  }

  private createApp(
    initialize: (typeof import('firebase-admin/app'))['initializeApp'],
    makeCert: (typeof import('firebase-admin/app'))['cert'],
  ): App {
    if (this.config.FIREBASE_CREDENTIALS_JSON) {
      const credentials = JSON.parse(this.config.FIREBASE_CREDENTIALS_JSON) as {
        project_id: string;
        client_email: string;
        private_key: string;
      };
      return initialize(
        {
          projectId: this.config.FIREBASE_PROJECT_ID,
          credential: makeCert({
            projectId: credentials.project_id,
            clientEmail: credentials.client_email,
            privateKey: credentials.private_key,
          }),
        },
        FIREBASE_APP_NAME,
      );
    }
    return initialize({ projectId: this.config.FIREBASE_PROJECT_ID }, FIREBASE_APP_NAME);
  }
}
