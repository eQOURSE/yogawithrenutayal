import {
  useCallback,
  useId,
  useState,
  type ButtonHTMLAttributes,
  type InputHTMLAttributes,
  type ReactNode,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { ToastContext } from "./toastContext";
import { clsx } from "clsx";
import styles from "./ui.module.css";
import {
  AlertTriangleIcon,
  CheckCircleIcon,
  EyeIcon,
  EyeOffIcon,
  XIcon,
} from "./Icons";

export type ButtonVariant =
  | "primary"
  | "secondary"
  | "tertiary"
  | "destructive"
  | "destructiveSolid";

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  readonly variant?: ButtonVariant;
  readonly compact?: boolean;
  readonly loading?: boolean;
}

export function Button({
  variant = "primary",
  compact = false,
  loading = false,
  disabled,
  className,
  children,
  type = "button",
  ...rest
}: ButtonProps) {
  const variantClass = {
    primary: styles.btnPrimary,
    secondary: styles.btnSecondary,
    tertiary: styles.btnTertiary,
    destructive: styles.btnDestructive,
    destructiveSolid: styles.btnDestructiveSolid,
  }[variant];

  return (
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={clsx(
        styles.btn,
        variantClass,
        compact && styles.btnCompact,
        className,
      )}
      {...rest}
    >
      {loading ? "Working…" : children}
    </button>
  );
}

export interface TextFieldProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly label: string;
  readonly helper?: string;
  readonly error?: string;
  readonly passwordToggle?: boolean;
}

export function TextField({
  label,
  helper,
  error,
  passwordToggle = false,
  type = "text",
  id,
  className,
  ...rest
}: TextFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  const [showPassword, setShowPassword] = useState(false);
  const resolvedType = passwordToggle
    ? showPassword
      ? "text"
      : "password"
    : type;

  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldLabel} htmlFor={inputId}>
        {label}
      </label>
      <div className={styles.inputWrap}>
        <input
          id={inputId}
          type={resolvedType}
          aria-invalid={Boolean(error) || undefined}
          className={clsx(
            styles.input,
            passwordToggle && styles.inputWithAdornment,
            error && styles.inputError,
            className,
          )}
          {...rest}
        />
        {passwordToggle && (
          <button
            type="button"
            className={styles.inputAdornmentBtn}
            aria-label={showPassword ? "Hide password" : "Show password"}
            onClick={() => setShowPassword((prev) => !prev)}
          >
            {showPassword ? <EyeOffIcon size={18} /> : <EyeIcon size={18} />}
          </button>
        )}
      </div>
      {helper && !error && <span className={styles.fieldHelper}>{helper}</span>}
      {error && (
        <span className={styles.fieldError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export interface TextAreaFieldProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  readonly label: string;
  readonly helper?: string;
  readonly error?: string;
}

export function TextAreaField({
  label,
  helper,
  error,
  id,
  className,
  ...rest
}: TextAreaFieldProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;

  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldLabel} htmlFor={inputId}>
        {label}
      </label>
      <textarea
        id={inputId}
        aria-invalid={Boolean(error) || undefined}
        className={clsx(styles.textarea, error && styles.inputError, className)}
        {...rest}
      />
      {helper && !error && <span className={styles.fieldHelper}>{helper}</span>}
      {error && (
        <span className={styles.fieldError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export interface SelectFieldProps
  extends SelectHTMLAttributes<HTMLSelectElement> {
  readonly label: string;
  readonly helper?: string;
  readonly error?: string;
  readonly children: ReactNode;
}

export function SelectField({
  label,
  helper,
  error,
  id,
  className,
  children,
  ...rest
}: SelectFieldProps) {
  const generatedId = useId();
  const selectId = id ?? generatedId;

  return (
    <div className={styles.fieldGroup}>
      <label className={styles.fieldLabel} htmlFor={selectId}>
        {label}
      </label>
      <select
        id={selectId}
        aria-invalid={Boolean(error) || undefined}
        className={clsx(styles.select, error && styles.inputError, className)}
        {...rest}
      >
        {children}
      </select>
      {helper && !error && <span className={styles.fieldHelper}>{helper}</span>}
      {error && (
        <span className={styles.fieldError} role="alert">
          {error}
        </span>
      )}
    </div>
  );
}

export interface CheckboxProps extends InputHTMLAttributes<HTMLInputElement> {
  readonly label: string;
}

export function Checkbox({ label, id, className, ...rest }: CheckboxProps) {
  const generatedId = useId();
  const inputId = id ?? generatedId;
  return (
    <label className={clsx(styles.checkboxLabel, className)} htmlFor={inputId}>
      <input
        id={inputId}
        type="checkbox"
        className={styles.checkboxInput}
        {...rest}
      />
      <span>{label}</span>
    </label>
  );
}

export type BadgeTone = "mint" | "peach" | "error" | "warning" | "neutral";

export function StatusBadge({
  tone = "neutral",
  children,
}: {
  readonly tone?: BadgeTone;
  readonly children: ReactNode;
}) {
  const toneClass = {
    mint: styles.badgeMint,
    peach: styles.badgePeach,
    error: styles.badgeError,
    warning: styles.badgeWarning,
    neutral: styles.badgeNeutral,
  }[tone];

  return <span className={clsx(styles.badge, toneClass)}>{children}</span>;
}

export function Card({
  variant = "default",
  className,
  children,
}: {
  readonly variant?: "default" | "surface" | "highlight";
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={clsx(
        styles.card,
        variant === "surface" && styles.cardSurface,
        variant === "highlight" && styles.cardHighlight,
        className,
      )}
    >
      {children}
    </div>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  readonly title: string;
  readonly subtitle?: string;
  readonly actions?: ReactNode;
}) {
  return (
    <header className={styles.pageHeader}>
      <div>
        <h1 className={styles.pageTitle}>{title}</h1>
        {subtitle && <p className={styles.pageSubtitle}>{subtitle}</p>}
      </div>
      {actions && <div className={styles.pageActions}>{actions}</div>}
    </header>
  );
}

export function EmptyState({
  title,
  description,
  icon,
  action,
}: {
  readonly title: string;
  readonly description: string;
  readonly icon?: ReactNode;
  readonly action?: ReactNode;
}) {
  return (
    <div className={styles.stateCard}>
      <div className={clsx(styles.stateIconCircle, styles.stateIconMint)}>
        {icon ?? <CheckCircleIcon size={24} />}
      </div>
      <h2>{title}</h2>
      <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
        {description}
      </p>
      {action}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message,
  requestId,
  onRetry,
}: {
  readonly title?: string;
  readonly message: string;
  readonly requestId?: string;
  readonly onRetry?: () => void;
}) {
  return (
    <div className={styles.stateCard} role="alert">
      <div className={clsx(styles.stateIconCircle, styles.stateIconError)}>
        <AlertTriangleIcon size={24} />
      </div>
      <h2>{title}</h2>
      <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
        {message}
      </p>
      {requestId && (
        <span style={{ fontSize: 12, color: "var(--text-muted)" }}>
          Request ID: {requestId}
        </span>
      )}
      {onRetry && (
        <Button variant="primary" onClick={onRetry}>
          Try again
        </Button>
      )}
    </div>
  );
}

export function LoadingSkeleton({ rows = 4 }: { readonly rows?: number }) {
  return (
    <Card>
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {Array.from({ length: rows }).map((_, idx) => (
          <div
            key={idx}
            className={styles.skeletonLine}
            style={{ width: idx % 2 === 0 ? "100%" : "78%" }}
          />
        ))}
      </div>
    </Card>
  );
}

export function Modal({
  open,
  title,
  onClose,
  maxWidth = 560,
  footer,
  children,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly maxWidth?: number;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  if (!open) return null;

  return (
    <div
      className={styles.scrim}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        className={styles.modal}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        style={{ maxWidth }}
      >
        <div className={styles.modalHeader}>
          <h2 id={titleId} className={styles.modalTitle}>
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close dialog"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--text-secondary)",
              padding: 6,
            }}
          >
            <XIcon size={20} />
          </button>
        </div>
        <div className={styles.modalBody}>{children}</div>
        {footer && <div className={styles.modalFooter}>{footer}</div>}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  title,
  onClose,
  footer,
  children,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly onClose: () => void;
  readonly footer?: ReactNode;
  readonly children: ReactNode;
}) {
  const titleId = useId();
  if (!open) return null;

  return (
    <div
      className={styles.drawerScrim}
      role="presentation"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside
        className={styles.drawer}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <div className={styles.modalHeader}>
          <h2 id={titleId} className={styles.modalTitle}>
            {title}
          </h2>
          <button
            type="button"
            aria-label="Close drawer"
            onClick={onClose}
            style={{
              background: "transparent",
              border: "none",
              cursor: "pointer",
              color: "var(--text-secondary)",
              padding: 6,
            }}
          >
            <XIcon size={20} />
          </button>
        </div>
        <div className={styles.modalBody} style={{ flex: 1 }}>
          {children}
        </div>
        {footer && <div className={styles.modalFooter}>{footer}</div>}
      </aside>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  destructive = false,
  loading = false,
  onCancel,
  onConfirm,
}: {
  readonly open: boolean;
  readonly title: string;
  readonly description: string;
  readonly confirmLabel?: string;
  readonly destructive?: boolean;
  readonly loading?: boolean;
  readonly onCancel: () => void;
  readonly onConfirm: () => void;
}) {
  return (
    <Modal
      open={open}
      title={title}
      onClose={onCancel}
      maxWidth={460}
      footer={
        <>
          <Button variant="secondary" onClick={onCancel} disabled={loading}>
            Cancel
          </Button>
          <Button
            variant={destructive ? "destructiveSolid" : "primary"}
            onClick={onConfirm}
            loading={loading}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p style={{ margin: 0, color: "var(--text-secondary)", fontSize: 14 }}>
        {description}
      </p>
    </Modal>
  );
}

interface ToastItem {
  readonly id: number;
  readonly message: string;
  readonly tone: "success" | "error";
}

export function ToastProvider({ children }: { readonly children: ReactNode }) {
  const [items, setItems] = useState<readonly ToastItem[]>([]);

  const pushToast = useCallback(
    (message: string, tone: "success" | "error" = "success") => {
      const id = Math.floor(Math.random() * 1_000_000_000);
      setItems((prev) => [...prev, { id, message, tone }]);
      window.setTimeout(() => {
        setItems((prev) => prev.filter((item) => item.id !== id));
      }, 4500);
    },
    [],
  );

  return (
    <ToastContext.Provider value={{ pushToast }}>
      {children}
      <div className={styles.toastStack} aria-live="polite">
        {items.map((item) => (
          <div
            key={item.id}
            className={clsx(
              styles.toast,
              item.tone === "error" && styles.toastError,
            )}
          >
            {item.tone === "success" ? (
              <CheckCircleIcon
                size={18}
                style={{ color: "var(--brand-primary)", flexShrink: 0 }}
              />
            ) : (
              <AlertTriangleIcon
                size={18}
                style={{ color: "var(--error)", flexShrink: 0 }}
              />
            )}
            <span>{item.message}</span>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
