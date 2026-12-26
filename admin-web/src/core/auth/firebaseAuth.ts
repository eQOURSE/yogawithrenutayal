import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  setPersistence,
  inMemoryPersistence,
  signInWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithPhoneNumber,
  RecaptchaVerifier,
  EmailAuthProvider,
  PhoneAuthProvider,
  reauthenticateWithCredential,
  signOut as firebaseSignOut,
  type Auth,
  type ConfirmationResult,
} from "firebase/auth";
import type { AppConfig } from "@/core/config";

export type SignInMethod = "phone" | "password";

export interface AuthIdentity {
  readonly uid: string;
  readonly idToken: string;
}

export interface PhoneSignInChallenge {
  readonly challengeId: string;
}

export type Reauthentication =
  | {
      readonly method: "password";
      readonly email: string;
      readonly password: string;
    }
  | {
      readonly method: "phone";
      readonly challenge: PhoneSignInChallenge;
      readonly code: string;
    };

export interface FirebaseAuthAdapter {
  signInWithEmail(email: string, password: string): Promise<AuthIdentity>;
  startPhoneSignIn(
    phoneE164: string,
    recaptchaContainer: HTMLElement,
  ): Promise<PhoneSignInChallenge>;
  confirmCode(
    challenge: PhoneSignInChallenge,
    code: string,
  ): Promise<AuthIdentity>;
  sendPasswordReset(email: string): Promise<void>;
  getFreshIdToken(forceRefresh: boolean): Promise<string>;
  getAuthTime(): Promise<number | null>;
  currentUid(): string | null;
  lastSignInMethod(): SignInMethod | null;
  reauthenticate(input: Reauthentication): Promise<AuthIdentity>;
  signOut(): Promise<void>;
}

export function createFirebaseAuthAdapter(
  config: AppConfig,
): FirebaseAuthAdapter {
  let app: FirebaseApp;
  const existing = getApps().find((a) => a.name === "admin-panel");
  if (existing) {
    app = existing;
  } else {
    app = initializeApp(config.firebase, "admin-panel");
  }
  const auth: Auth = getAuth(app);
  if (config.firebaseAuthEmulatorUrl) {
    try {
      connectAuthEmulator(auth, config.firebaseAuthEmulatorUrl, {
        disableWarnings: true,
      });
    } catch {
      // Emulator already connected
    }
  }
  void setPersistence(auth, inMemoryPersistence);

  const pendingChallenges = new Map<string, ConfirmationResult>();
  let verifier: RecaptchaVerifier | null = null;
  let lastMethod: SignInMethod | null = null;

  function resetVerifier() {
    if (verifier) {
      try {
        verifier.clear();
      } catch {
        // Ignore clear error
      }
      verifier = null;
    }
  }

  return {
    async signInWithEmail(email, password) {
      const cred = await signInWithEmailAndPassword(auth, email, password);
      const idToken = await cred.user.getIdToken(true);
      lastMethod = "password";
      return { uid: cred.user.uid, idToken };
    },

    async startPhoneSignIn(phoneE164, recaptchaContainer) {
      resetVerifier();
      verifier = new RecaptchaVerifier(auth, recaptchaContainer, {
        size: "invisible",
      });
      try {
        const confirmation = await signInWithPhoneNumber(
          auth,
          phoneE164,
          verifier,
        );
        const challengeId = `chl_${Math.random().toString(36).slice(2, 10)}`;
        pendingChallenges.set(challengeId, confirmation);
        return { challengeId };
      } catch (err) {
        resetVerifier();
        throw err;
      }
    },

    async confirmCode(challenge, code) {
      const confirmation = pendingChallenges.get(challenge.challengeId);
      if (!confirmation) {
        throw new Error("PHONE_CHALLENGE_EXPIRED");
      }
      const cred = await confirmation.confirm(code);
      pendingChallenges.delete(challenge.challengeId);
      const idToken = await cred.user.getIdToken(true);
      lastMethod = "phone";
      return { uid: cred.user.uid, idToken };
    },

    async sendPasswordReset(email) {
      await sendPasswordResetEmail(auth, email);
    },

    async getFreshIdToken(forceRefresh) {
      if (!auth.currentUser) {
        throw new Error("NO_ACTIVE_FIREBASE_USER");
      }
      return auth.currentUser.getIdToken(forceRefresh);
    },

    async getAuthTime() {
      if (!auth.currentUser) {
        return null;
      }
      const result = await auth.currentUser.getIdTokenResult();
      const authTimeStr = result.authTime;
      const ms = Date.parse(authTimeStr);
      return Number.isFinite(ms) ? Math.floor(ms / 1000) : null;
    },

    currentUid() {
      return auth.currentUser?.uid ?? null;
    },

    lastSignInMethod() {
      return lastMethod;
    },

    async reauthenticate(input) {
      const user = auth.currentUser;
      if (!user) {
        if (input.method === "password") {
          const cred = await signInWithEmailAndPassword(
            auth,
            input.email,
            input.password,
          );
          const idToken = await cred.user.getIdToken(true);
          lastMethod = "password";
          return { uid: cred.user.uid, idToken };
        }
        const confirmation = pendingChallenges.get(input.challenge.challengeId);
        if (!confirmation) {
          throw new Error("PHONE_CHALLENGE_EXPIRED");
        }
        const cred = await confirmation.confirm(input.code);
        pendingChallenges.delete(input.challenge.challengeId);
        const idToken = await cred.user.getIdToken(true);
        lastMethod = "phone";
        return { uid: cred.user.uid, idToken };
      }

      if (input.method === "password") {
        const credential = EmailAuthProvider.credential(
          input.email,
          input.password,
        );
        const cred = await reauthenticateWithCredential(user, credential);
        const idToken = await cred.user.getIdToken(true);
        return { uid: cred.user.uid, idToken };
      }

      const confirmation = pendingChallenges.get(input.challenge.challengeId);
      if (!confirmation) {
        throw new Error("PHONE_CHALLENGE_EXPIRED");
      }
      const verificationId = confirmation.verificationId;
      const phoneCredential = PhoneAuthProvider.credential(
        verificationId,
        input.code,
      );
      const cred = await reauthenticateWithCredential(user, phoneCredential);
      pendingChallenges.delete(input.challenge.challengeId);
      const idToken = await cred.user.getIdToken(true);
      return { uid: cred.user.uid, idToken };
    },

    async signOut() {
      resetVerifier();
      pendingChallenges.clear();
      lastMethod = null;
      await firebaseSignOut(auth);
    },
  };
}
