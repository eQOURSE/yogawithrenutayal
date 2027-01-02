import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import type {
  FirebaseAuthAdapter,
  PhoneSignInChallenge,
  SignInMethod,
} from "@/core/auth/firebaseAuth";
import type { SessionStore } from "@/core/auth/sessionStore";
import type { ApiClient } from "@/core/network/apiClient";
import type { Clock } from "@/core/clock";
import { SafeApiError } from "@/core/errors/ApiError";
import { resolveReturnTo } from "@/core/access/returnTo";
import { Button, Card, TextField } from "@/shared/ui/Primitives";
import uiStyles from "@/shared/ui/ui.module.css";

interface SignInResponse {
  readonly staff: {
    readonly id: string;
    readonly displayName: string;
    readonly isSuperAdmin: boolean;
    readonly isOwner: boolean;
  };
  readonly csrfToken: string;
  readonly expiresAt: string;
}

function formatCountdown(seconds: number): string {
  const clamped = Math.max(0, seconds);
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function SignInPage({
  auth,
  api,
  session,
  clock,
}: {
  readonly auth: FirebaseAuthAdapter;
  readonly api: ApiClient;
  readonly session: SessionStore;
  readonly clock: Clock;
}) {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const [tab, setTab] = useState<SignInMethod>("password");
  const [forgotMode, setForgotMode] = useState(false);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [challenge, setChallenge] = useState<PhoneSignInChallenge | null>(null);

  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [rateLimitUntilMs, setRateLimitUntilMs] = useState<number | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);

  const recaptchaRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!rateLimitUntilMs) {
      return;
    }
    const timer = window.setInterval(() => {
      const diff = Math.ceil((rateLimitUntilMs - clock.now().getTime()) / 1000);
      if (diff <= 0) {
        setRateLimitUntilMs(null);
        setRemainingSeconds(0);
      } else {
        setRemainingSeconds(diff);
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [rateLimitUntilMs, clock]);

  const isLockedOut = remainingSeconds > 0;

  async function exchangeSession(idToken: string) {
    try {
      return await api.request<SignInResponse>({
        method: "POST",
        path: "/admin/auth/sessions",
        body: { idToken },
      });
    } catch (err) {
      if (err instanceof SafeApiError && err.code === "ID_TOKEN_REPLAYED") {
        const freshToken = await auth.getFreshIdToken(true);
        return await api.request<SignInResponse>({
          method: "POST",
          path: "/admin/auth/sessions",
          body: { idToken: freshToken },
        });
      }
      throw err;
    }
  }

  async function completeSignIn(idToken: string) {
    try {
      const exchange = await exchangeSession(idToken);
      await session.acceptSessionExchange(exchange);
      const origin =
        typeof window !== "undefined"
          ? window.location.origin
          : "http://localhost";
      const target = resolveReturnTo(searchParams.get("returnTo"), origin);
      navigate(target, { replace: true });
    } catch (err) {
      if (err instanceof SafeApiError) {
        if (
          err.code === "STAFF_ACCESS_DENIED" ||
          err.code === "STAFF_EMAIL_NOT_VERIFIED" ||
          err.code === "STAFF_SIGN_IN_METHOD_NOT_ALLOWED"
        ) {
          await auth.signOut().catch(() => undefined);
        }
        if (err.code === "RATE_LIMITED" && err.retryAfter) {
          setRateLimitUntilMs(clock.now().getTime() + err.retryAfter * 1000);
          setRemainingSeconds(err.retryAfter);
        }
        setErrorMsg(err.userMessage);
        return;
      }
      setErrorMsg("Unable to complete sign-in. Try again.");
    }
  }

  async function handleEmailSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isLockedOut) return;
    setErrorMsg(null);
    if (!email.trim() || !password) {
      setErrorMsg("Enter both work email and password.");
      return;
    }
    setSubmitting(true);
    try {
      const identity = await auth.signInWithEmail(email.trim(), password);
      setPassword("");
      await completeSignIn(identity.idToken);
    } catch {
      setErrorMsg(
        "Sign-in failed. Verify your email and password and try again.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendOtp() {
    if (isLockedOut) return;
    setErrorMsg(null);
    if (!/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
      setErrorMsg(
        "Enter a valid phone number in E.164 format (e.g. +919876543210).",
      );
      return;
    }
    if (!recaptchaRef.current) return;
    setSubmitting(true);
    try {
      const res = await auth.startPhoneSignIn(
        phone.trim(),
        recaptchaRef.current,
      );
      setChallenge(res);
    } catch {
      setErrorMsg("Could not send verification code. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePhoneSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (isLockedOut || !challenge) return;
    setErrorMsg(null);
    if (!/^\d{6}$/.test(otp.trim())) {
      setErrorMsg("Enter the 6-digit verification code.");
      return;
    }
    setSubmitting(true);
    try {
      const identity = await auth.confirmCode(challenge, otp.trim());
      setOtp("");
      await completeSignIn(identity.idToken);
    } catch {
      setErrorMsg("Verification failed. Check the code and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleForgotSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    if (!email.trim()) {
      setErrorMsg("Enter your work email address.");
      return;
    }
    setSubmitting(true);
    try {
      await auth.sendPasswordReset(email.trim());
    } catch {
      // Intentionally neutral: never leak whether account exists
    } finally {
      setResetSent(true);
      setSubmitting(false);
    }
  }

  return (
    <div
      style={{
        minHeight: "100vh",
        background: "var(--bg-surface)",
        display: "flex",
        flexDirection: "column",
        alignItems: "center",
        justifyContent: "center",
        padding: 24,
        gap: 16,
      }}
    >
      <div style={{ width: "100%", maxWidth: 440 }}>
        <Card className="">
          <div
            style={{
              margin: "-20px -20px 20px",
              padding: "24px 20px",
              background: "var(--brand-secondary)",
              borderTopLeftRadius: "var(--radius-card)",
              borderTopRightRadius: "var(--radius-card)",
              textAlign: "center",
            }}
          >
            <h1 style={{ fontSize: 28, lineHeight: "36px" }}>
              Yoga With Renu Tayal
            </h1>
            <p
              style={{
                margin: "4px 0 0",
                fontSize: 14,
                color: "var(--text-secondary)",
                fontWeight: 500,
              }}
            >
              Staff & Admin Portal
            </p>
          </div>

          {!forgotMode ? (
            <>
              <div
                role="tablist"
                aria-label="Sign-in method"
                style={{
                  display: "grid",
                  gridTemplateColumns: "1fr 1fr",
                  gap: 6,
                  background: "var(--bg-surface)",
                  padding: 4,
                  borderRadius: 12,
                  marginBottom: 18,
                }}
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "password"}
                  onClick={() => {
                    setTab("password");
                    setErrorMsg(null);
                  }}
                  style={{
                    minHeight: 40,
                    borderRadius: 10,
                    border: "none",
                    cursor: "pointer",
                    fontWeight: 600,
                    fontSize: 14,
                    background:
                      tab === "password" ? "var(--neutral-0)" : "transparent",
                    color:
                      tab === "password"
                        ? "var(--brand-primary)"
                        : "var(--text-secondary)",
                  }}
                >
                  Email & Password
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === "phone"}
                  onClick={() => {
                    setTab("phone");
                    setErrorMsg(null);
                  }}
                  style={{
                    minHeight: 40,
                    borderRadius: 10,
                    border: "none",
                    cursor: "pointer",
                    fontWeight: 600,
                    fontSize: 14,
                    background:
                      tab === "phone" ? "var(--neutral-0)" : "transparent",
                    color:
                      tab === "phone"
                        ? "var(--brand-primary)"
                        : "var(--text-secondary)",
                  }}
                >
                  Phone OTP
                </button>
              </div>

              {isLockedOut && (
                <div
                  className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
                  role="alert"
                  style={{ marginBottom: 16 }}
                >
                  Too many sign-in attempts. Please wait{" "}
                  <strong>{formatCountdown(remainingSeconds)}</strong> before
                  trying again.
                </div>
              )}

              {errorMsg && !isLockedOut && (
                <div
                  className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
                  role="alert"
                  style={{ marginBottom: 16 }}
                >
                  {errorMsg}
                </div>
              )}

              {tab === "password" ? (
                <form
                  onSubmit={handleEmailSubmit}
                  style={{ display: "flex", flexDirection: "column", gap: 16 }}
                >
                  <TextField
                    label="Work email"
                    type="email"
                    autoComplete="username"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@yogawithrenutayal.com"
                  />
                  <TextField
                    label="Password"
                    passwordToggle
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                  />
                  <div style={{ display: "flex", justifyContent: "flex-end" }}>
                    <button
                      type="button"
                      onClick={() => {
                        setForgotMode(true);
                        setResetSent(false);
                        setErrorMsg(null);
                      }}
                      style={{
                        background: "transparent",
                        border: "none",
                        color: "var(--brand-primary)",
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                        padding: 0,
                      }}
                    >
                      Forgot password?
                    </button>
                  </div>
                  <Button
                    type="submit"
                    variant="primary"
                    loading={submitting}
                    disabled={isLockedOut}
                  >
                    Sign in
                  </Button>
                </form>
              ) : (
                <form
                  onSubmit={handlePhoneSubmit}
                  style={{ display: "flex", flexDirection: "column", gap: 16 }}
                >
                  <div
                    style={{ display: "flex", gap: 10, alignItems: "flex-end" }}
                  >
                    <div style={{ flex: 1 }}>
                      <TextField
                        label="Phone number"
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+919876543210"
                      />
                    </div>
                    <Button
                      variant="secondary"
                      onClick={handleSendOtp}
                      disabled={isLockedOut}
                      loading={submitting && !challenge}
                    >
                      {challenge ? "Resend" : "Send OTP"}
                    </Button>
                  </div>
                  {challenge && (
                    <TextField
                      label="6-digit OTP"
                      inputMode="numeric"
                      value={otp}
                      onChange={(e) => setOtp(e.target.value)}
                      placeholder="123456"
                    />
                  )}
                  <Button
                    type="submit"
                    variant="primary"
                    loading={submitting}
                    disabled={isLockedOut || !challenge}
                  >
                    Verify & Sign in
                  </Button>
                  <div ref={recaptchaRef} />
                </form>
              )}
            </>
          ) : (
            <form
              onSubmit={handleForgotSubmit}
              style={{ display: "flex", flexDirection: "column", gap: 16 }}
            >
              <h2 style={{ fontSize: 20 }}>Reset password</h2>
              <p
                style={{
                  margin: 0,
                  fontSize: 14,
                  color: "var(--text-secondary)",
                }}
              >
                Enter your work email and we will send password reset
                instructions if an eligible staff account exists.
              </p>
              {resetSent && (
                <div
                  className={`${uiStyles.alertBanner} ${uiStyles.alertMint}`}
                >
                  If a staff account exists for that email, a reset link has
                  been sent.
                </div>
              )}
              {errorMsg && (
                <div
                  className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
                  role="alert"
                >
                  {errorMsg}
                </div>
              )}
              <TextField
                label="Work email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@yogawithrenutayal.com"
              />
              <div
                style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}
              >
                <Button
                  variant="secondary"
                  onClick={() => {
                    setForgotMode(false);
                    setErrorMsg(null);
                  }}
                >
                  Back to sign in
                </Button>
                <Button type="submit" variant="primary" loading={submitting}>
                  Send reset link
                </Button>
              </div>
            </form>
          )}
        </Card>
      </div>

      <Link
        to="/status"
        style={{
          fontSize: 13,
          color: "var(--text-secondary)",
          textDecoration: "underline",
        }}
      >
        System status (/status)
      </Link>
    </div>
  );
}
