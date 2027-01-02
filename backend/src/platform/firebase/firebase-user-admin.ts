import type { App } from 'firebase-admin/app';
import type { Auth, UserRecord } from 'firebase-admin/auth';
import type { AppConfig } from '../../core/config/config.schema';

export interface FirebaseUserInput {
  email?: string;
  phoneNumber?: string;
  displayName?: string;
  emailVerified?: boolean;
}

export abstract class FirebaseUserAdmin {
  abstract getUserByEmail(email: string): Promise<UserRecord | undefined>;
  abstract getUserByPhoneNumber(phoneNumber: string): Promise<UserRecord | undefined>;
  abstract createUser(input: FirebaseUserInput): Promise<UserRecord>;
  abstract updateUser(uid: string, input: FirebaseUserInput): Promise<UserRecord>;
  abstract deleteUser(uid: string): Promise<void>;
}

export class FirebaseUserAdminImpl extends FirebaseUserAdmin {
  private auth: Auth | undefined;

  constructor(
    private readonly config: AppConfig,
    private readonly appName = 'yoga-backend-staff',
  ) {
    super();
  }

  async getUserByEmail(email: string): Promise<UserRecord | undefined> {
    try {
      return await (await this.getAuth()).getUserByEmail(email);
    } catch (error) {
      if (this.notFound(error)) return undefined;
      throw error;
    }
  }

  async getUserByPhoneNumber(phoneNumber: string): Promise<UserRecord | undefined> {
    try {
      return await (await this.getAuth()).getUserByPhoneNumber(phoneNumber);
    } catch (error) {
      if (this.notFound(error)) return undefined;
      throw error;
    }
  }

  createUser(input: FirebaseUserInput) {
    return this.getAuth().then((auth) => auth.createUser(input));
  }

  updateUser(uid: string, input: FirebaseUserInput) {
    return this.getAuth().then((auth) => auth.updateUser(uid, input));
  }

  async deleteUser(uid: string): Promise<void> {
    try {
      await (await this.getAuth()).deleteUser(uid);
    } catch (error) {
      if (this.notFound(error)) return;
      throw error;
    }
  }

  private notFound(error: unknown): boolean {
    return (
      typeof error === 'object' && error !== null && 'code' in error && error.code === 'auth/user-not-found'
    );
  }

  private async getAuth(): Promise<Auth> {
    if (this.auth) return this.auth;
    const [{ cert, getApps, initializeApp }, { getAuth }] = await Promise.all([
      import('firebase-admin/app'),
      import('firebase-admin/auth'),
    ]);
    const app =
      getApps().find((candidate) => candidate.name === this.appName) ?? this.createApp(initializeApp, cert);
    this.auth = getAuth(app);
    return this.auth;
  }

  private createApp(
    initialize: (typeof import('firebase-admin/app'))['initializeApp'],
    makeCert: (typeof import('firebase-admin/app'))['cert'],
  ): App {
    if (!this.config.FIREBASE_CREDENTIALS_JSON)
      return initialize({ projectId: this.config.FIREBASE_PROJECT_ID }, this.appName);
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
      this.appName,
    );
  }
}
