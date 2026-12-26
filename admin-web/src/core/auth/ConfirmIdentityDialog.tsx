import { useRef, useState } from "react";
import type {
  AuthIdentity,
  FirebaseAuthAdapter,
  PhoneSignInChallenge,
  SignInMethod,
} from "@/core/auth/firebaseAuth";
import { Button, Modal, TextField } from "@/shared/ui/Primitives";
import { LockIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

interface ConfirmIdentityDialogProps {
  readonly open: boolean;
  readonly preferredMethod: SignInMethod | null;
  readonly externalError?: string | null;
  readonly auth: FirebaseAuthAdapter;
  readonly onCancel: () => void;
  readonly onVerified: (identity: AuthIdentity) => void;
}

export function ConfirmIdentityDialog({
  open,
  preferredMethod,
  externalError,
  auth,
  onCancel,
  onVerified,
}: ConfirmIdentityDialogProps) {
  const [tab, setTab] = useState<SignInMethod>(preferredMethod ?? "password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [phone, setPhone] = useState("");
  const [otp, setOtp] = useState("");
  const [challenge, setChallenge] = useState<PhoneSignInChallenge | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const recaptchaRef = useRef<HTMLDivElement | null>(null);

  const displayError = externalError ?? error;

  async function handlePasswordConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!email.trim() || !password) {
      setError("Enter your work email and current password.");
      return;
    }
    setSubmitting(true);
    try {
      const identity = await auth.reauthenticate({
        method: "password",
        email: email.trim(),
        password,
      });
      setPassword("");
      onVerified(identity);
    } catch {
      setError("Verification failed. Check your credentials and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendOtp() {
    setError(null);
    if (!/^\+[1-9]\d{7,14}$/.test(phone.trim())) {
      setError("Enter phone number in E.164 format (e.g. +919876543210).");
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
      setError("Unable to send OTP right now. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handlePhoneConfirm(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    if (!challenge || !otp.trim()) {
      setError("Enter the 6-digit OTP code.");
      return;
    }
    setSubmitting(true);
    try {
      const identity = await auth.reauthenticate({
        method: "phone",
        challenge,
        code: otp.trim(),
      });
      setOtp("");
      setChallenge(null);
      onVerified(identity);
    } catch {
      setError("OTP verification failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Modal
      open={open}
      title="Confirm it's you"
      onClose={onCancel}
      maxWidth={480}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={submitting}>
            Cancel
          </Button>
          {tab === "password" ? (
            <Button
              type="submit"
              form="confirm-identity-password-form"
              variant="primary"
              loading={submitting}
            >
              Verify & continue
            </Button>
          ) : (
            <Button
              type="submit"
              form="confirm-identity-phone-form"
              variant="primary"
              loading={submitting}
              disabled={!challenge}
            >
              Verify & continue
            </Button>
          )}
        </>
      }
    >
      <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: "9999px",
            background: "var(--brand-secondary)",
            color: "var(--brand-primary)",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            flexShrink: 0,
          }}
        >
          <LockIcon size={18} />
        </div>
        <p style={{ margin: 0, fontSize: 14, color: "var(--text-secondary)" }}>
          This sensitive action requires recent identity verification. Choose a
          method to continue.
        </p>
      </div>

      <div
        role="tablist"
        aria-label="Verification method"
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 8,
          background: "var(--bg-surface)",
          padding: 4,
          borderRadius: 12,
        }}
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === "password"}
          onClick={() => {
            setTab("password");
            setError(null);
          }}
          style={{
            minHeight: 40,
            borderRadius: 10,
            border: "none",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 14,
            background: tab === "password" ? "var(--neutral-0)" : "transparent",
            color:
              tab === "password"
                ? "var(--brand-primary)"
                : "var(--text-secondary)",
          }}
        >
          Password
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "phone"}
          onClick={() => {
            setTab("phone");
            setError(null);
          }}
          style={{
            minHeight: 40,
            borderRadius: 10,
            border: "none",
            cursor: "pointer",
            fontWeight: 600,
            fontSize: 14,
            background: tab === "phone" ? "var(--neutral-0)" : "transparent",
            color:
              tab === "phone"
                ? "var(--brand-primary)"
                : "var(--text-secondary)",
          }}
        >
          Phone OTP
        </button>
      </div>

      {displayError && (
        <div
          className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
          role="alert"
        >
          {displayError}
        </div>
      )}

      {tab === "password" ? (
        <form
          id="confirm-identity-password-form"
          onSubmit={handlePasswordConfirm}
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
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
            label="Current password"
            passwordToggle
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </form>
      ) : (
        <form
          id="confirm-identity-phone-form"
          onSubmit={handlePhoneConfirm}
          style={{ display: "flex", flexDirection: "column", gap: 14 }}
        >
          <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
            <div style={{ flex: 1 }}>
              <TextField
                label="Phone number (E.164)"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+919876543210"
              />
            </div>
            <Button
              variant="secondary"
              onClick={handleSendOtp}
              loading={submitting && !challenge}
            >
              {challenge ? "Resend OTP" : "Send OTP"}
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
          <div ref={recaptchaRef} />
        </form>
      )}
    </Modal>
  );
}
