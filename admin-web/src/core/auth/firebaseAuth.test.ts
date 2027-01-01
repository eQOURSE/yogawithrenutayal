import { describe, expect, it, vi } from "vitest";
import { createFirebaseAuthAdapter } from "./firebaseAuth";
import type { AppConfig } from "@/core/config";

type FakeFirebaseUser = {
  uid: string;
  getIdToken: ReturnType<typeof vi.fn>;
  getIdTokenResult: ReturnType<typeof vi.fn>;
};

const firebaseMocks = vi.hoisted(() => ({
  apps: [] as Array<{ name: string }>,
  initializeApp: vi.fn((config: unknown, name: string) => ({ config, name })),
  getApps: vi.fn(() => firebaseMocks.apps),
  getAuth: vi.fn(),
  connectAuthEmulator: vi.fn(),
  setPersistence: vi.fn().mockResolvedValue(undefined),
  inMemoryPersistence: { type: "in-memory" },
  signInWithEmailAndPassword: vi.fn(),
  sendPasswordResetEmail: vi.fn().mockResolvedValue(undefined),
  signInWithPhoneNumber: vi.fn(),
  RecaptchaVerifier: vi.fn(),
  EmailAuthProvider: { credential: vi.fn() },
  PhoneAuthProvider: { credential: vi.fn() },
  reauthenticateWithCredential: vi.fn(),
  firebaseSignOut: vi.fn().mockResolvedValue(undefined),
  auth: { currentUser: null as FakeFirebaseUser | null },
}));

vi.mock("firebase/app", () => ({
  getApps: firebaseMocks.getApps,
  initializeApp: firebaseMocks.initializeApp,
}));

vi.mock("firebase/auth", () => ({
  getAuth: firebaseMocks.getAuth,
  connectAuthEmulator: firebaseMocks.connectAuthEmulator,
  setPersistence: firebaseMocks.setPersistence,
  inMemoryPersistence: firebaseMocks.inMemoryPersistence,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmailAndPassword,
  sendPasswordResetEmail: firebaseMocks.sendPasswordResetEmail,
  signInWithPhoneNumber: firebaseMocks.signInWithPhoneNumber,
  RecaptchaVerifier: firebaseMocks.RecaptchaVerifier,
  EmailAuthProvider: firebaseMocks.EmailAuthProvider,
  PhoneAuthProvider: firebaseMocks.PhoneAuthProvider,
  reauthenticateWithCredential: firebaseMocks.reauthenticateWithCredential,
  signOut: firebaseMocks.firebaseSignOut,
}));

const config: AppConfig = {
  apiBaseUrl: "http://localhost:3000",
  firebase: {
    apiKey: "test-api-key",
    authDomain: "test.firebaseapp.com",
    projectId: "test-project",
    appId: "test-app",
  },
  mode: "test",
};

function user(uid = "staff-1", token = "test-id-token") {
  return {
    uid,
    getIdToken: vi.fn().mockResolvedValue(token),
    getIdTokenResult: vi
      .fn()
      .mockResolvedValue({ authTime: "2026-12-16T10:00:01.000Z" }),
  };
}

function resetAuth() {
  vi.clearAllMocks();
  firebaseMocks.apps.length = 0;
  firebaseMocks.auth.currentUser = null;
  firebaseMocks.getAuth.mockReturnValue(firebaseMocks.auth);
  firebaseMocks.RecaptchaVerifier.mockImplementation(function () {
    return { clear: vi.fn() };
  });
}

describe("Firebase auth adapter (FR-110)", () => {
  it("FR-110 reuses an existing app, configures memory persistence, and only connects the emulator when configured", () => {
    resetAuth();
    const existing = { name: "admin-panel" };
    firebaseMocks.apps.push(existing);

    createFirebaseAuthAdapter({
      ...config,
      firebaseAuthEmulatorUrl: "http://127.0.0.1:9099",
    });

    expect(firebaseMocks.initializeApp).not.toHaveBeenCalled();
    expect(firebaseMocks.getAuth).toHaveBeenCalledWith(existing);
    expect(firebaseMocks.setPersistence).toHaveBeenCalledWith(
      firebaseMocks.auth,
      firebaseMocks.inMemoryPersistence,
    );
    expect(firebaseMocks.connectAuthEmulator).toHaveBeenCalledWith(
      firebaseMocks.auth,
      "http://127.0.0.1:9099",
      { disableWarnings: true },
    );

    resetAuth();
    createFirebaseAuthAdapter(config);
    expect(firebaseMocks.initializeApp).toHaveBeenCalledWith(
      config.firebase,
      "admin-panel",
    );
    expect(firebaseMocks.connectAuthEmulator).not.toHaveBeenCalled();
  });

  it("FR-110 returns identities for password sign-in, phone sign-in and code confirmation", async () => {
    resetAuth();
    const passwordUser = user("staff-password");
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({
      user: passwordUser,
    });
    const adapter = createFirebaseAuthAdapter(config);

    await expect(
      adapter.signInWithEmail("staff@example.test", "password-for-test"),
    ).resolves.toEqual({ uid: "staff-password", idToken: "test-id-token" });
    expect(adapter.lastSignInMethod()).toBe("password");

    const confirmation = {
      verificationId: "verification-id",
      confirm: vi.fn().mockResolvedValue({ user: user("staff-phone") }),
    };
    firebaseMocks.signInWithPhoneNumber.mockResolvedValue(confirmation);
    const challenge = await adapter.startPhoneSignIn(
      "+910000000001",
      document.createElement("div"),
    );
    expect(challenge.challengeId).toMatch(/^chl_/);
    await expect(adapter.confirmCode(challenge, "123456")).resolves.toEqual({
      uid: "staff-phone",
      idToken: "test-id-token",
    });
    expect(adapter.lastSignInMethod()).toBe("phone");
    expect(confirmation.confirm).toHaveBeenCalledWith("123456");
  });

  it("FR-110 exposes auth time and uid only for a signed-in user", async () => {
    resetAuth();
    const adapter = createFirebaseAuthAdapter(config);
    await expect(adapter.getAuthTime()).resolves.toBeNull();
    expect(adapter.currentUid()).toBeNull();
    await expect(adapter.getFreshIdToken(true)).rejects.toThrow(
      "NO_ACTIVE_FIREBASE_USER",
    );

    firebaseMocks.auth.currentUser = user("staff-1", "fresh-token");
    await expect(adapter.getAuthTime()).resolves.toBe(1797415201);
  });

  it("FR-110 supports fresh tokens, password and phone re-authentication, reset and sign-out", async () => {
    resetAuth();
    const current = user("current-staff", "current-token");
    firebaseMocks.auth.currentUser = current;
    const adapter = createFirebaseAuthAdapter(config);
    await expect(adapter.getFreshIdToken(false)).resolves.toBe("current-token");

    const passwordCredential = { kind: "password-credential" };
    firebaseMocks.EmailAuthProvider.credential.mockReturnValue(
      passwordCredential,
    );
    firebaseMocks.reauthenticateWithCredential.mockResolvedValue({
      user: user("current-staff", "reauth-password-token"),
    });
    await expect(
      adapter.reauthenticate({
        method: "password",
        email: "staff@example.test",
        password: "password-for-test",
      }),
    ).resolves.toEqual({
      uid: "current-staff",
      idToken: "reauth-password-token",
    });
    expect(firebaseMocks.EmailAuthProvider.credential).toHaveBeenCalledWith(
      "staff@example.test",
      "password-for-test",
    );

    await adapter.sendPasswordReset("staff@example.test");
    expect(firebaseMocks.sendPasswordResetEmail).toHaveBeenCalled();
    await adapter.signOut();
    expect(firebaseMocks.firebaseSignOut).toHaveBeenCalledWith(
      firebaseMocks.auth,
    );
    expect(adapter.lastSignInMethod()).toBeNull();
  });

  it("FR-110 reauthenticates a phone challenge and rejects an expired challenge", async () => {
    resetAuth();
    const adapter = createFirebaseAuthAdapter(config);
    const confirmation = {
      verificationId: "verification-id",
      confirm: vi.fn(),
    };
    firebaseMocks.signInWithPhoneNumber.mockResolvedValue(confirmation);
    const challenge = await adapter.startPhoneSignIn(
      "+910000000001",
      document.createElement("div"),
    );
    const credential = { kind: "phone-credential" };
    firebaseMocks.PhoneAuthProvider.credential.mockReturnValue(credential);
    firebaseMocks.reauthenticateWithCredential.mockResolvedValue({
      user: user("staff-phone", "phone-reauth-token"),
    });
    firebaseMocks.auth.currentUser = user("staff-phone");

    await expect(
      adapter.reauthenticate({ method: "phone", challenge, code: "123456" }),
    ).resolves.toEqual({ uid: "staff-phone", idToken: "phone-reauth-token" });
    expect(firebaseMocks.PhoneAuthProvider.credential).toHaveBeenCalledWith(
      "verification-id",
      "123456",
    );
    await expect(
      adapter.confirmCode({ challengeId: "missing" }, "123456"),
    ).rejects.toThrow("PHONE_CHALLENGE_EXPIRED");
  });

  it("FR-110 propagates Firebase errors without changing or exposing tokens", async () => {
    resetAuth();
    const firebaseError = new Error("firebase failure test-id-token");
    firebaseMocks.signInWithEmailAndPassword.mockRejectedValue(firebaseError);
    const adapter = createFirebaseAuthAdapter(config);

    await expect(
      adapter.signInWithEmail("staff@example.test", "password-for-test"),
    ).rejects.toBe(firebaseError);
    expect(firebaseError.message).toBe("firebase failure test-id-token");
  });

  it("FR-110 handles emulator reuse, invalid auth times, verifier failures and missing phone challenges", async () => {
    resetAuth();
    firebaseMocks.connectAuthEmulator.mockImplementationOnce(() => {
      throw new Error("already connected");
    });
    firebaseMocks.auth.currentUser = {
      ...user("staff-1"),
      getIdTokenResult: vi.fn().mockResolvedValue({ authTime: "not-a-date" }),
    };
    const adapter = createFirebaseAuthAdapter({
      ...config,
      firebaseAuthEmulatorUrl: "http://127.0.0.1:9099",
    });
    await expect(adapter.getAuthTime()).resolves.toBeNull();
    await expect(
      adapter.reauthenticate({
        method: "phone",
        challenge: { challengeId: "missing" },
        code: "123456",
      }),
    ).rejects.toThrow("PHONE_CHALLENGE_EXPIRED");

    firebaseMocks.signInWithPhoneNumber.mockRejectedValue(
      new Error("sms failure"),
    );
    await expect(
      adapter.startPhoneSignIn("+910000000001", document.createElement("div")),
    ).rejects.toThrow("sms failure");
  });

  it("FR-110 supports password and phone re-authentication when no Firebase user is active", async () => {
    resetAuth();
    const passwordUser = user("staff-password", "password-token");
    firebaseMocks.signInWithEmailAndPassword.mockResolvedValue({
      user: passwordUser,
    });
    const adapter = createFirebaseAuthAdapter(config);
    await expect(
      adapter.reauthenticate({
        method: "password",
        email: "staff@example.test",
        password: "password-for-test",
      }),
    ).resolves.toEqual({ uid: "staff-password", idToken: "password-token" });

    const confirmation = {
      verificationId: "verification-id",
      confirm: vi
        .fn()
        .mockResolvedValue({ user: user("staff-phone", "phone-token") }),
    };
    firebaseMocks.signInWithPhoneNumber.mockResolvedValue(confirmation);
    const challenge = await adapter.startPhoneSignIn(
      "+910000000001",
      document.createElement("div"),
    );
    firebaseMocks.auth.currentUser = null;
    await expect(
      adapter.reauthenticate({ method: "phone", challenge, code: "123456" }),
    ).resolves.toEqual({ uid: "staff-phone", idToken: "phone-token" });
  });
});
