import { useState } from "react";
import { Button, Modal, TextAreaField } from "@/shared/ui/Primitives";

export type StudentAction = "suspend" | "lift" | "block" | "unblock";

const ACTION_LABELS: Record<StudentAction, string> = {
  suspend: "Suspend student",
  lift: "Lift suspension",
  block: "Block student",
  unblock: "Unblock student",
};

function stripControlCharacters(value: string): string {
  return Array.from(value)
    .filter((character) => {
      const code = character.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join("");
}

type StudentActionModalProps = {
  readonly action: StudentAction | null;
  readonly saving: boolean;
  readonly serverError: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (reason: string, subscriptionNote?: string) => void;
};

type StudentActionModalContentProps = Omit<
  StudentActionModalProps,
  "action"
> & { readonly action: StudentAction };

export function StudentActionModal(props: StudentActionModalProps) {
  const { action } = props;
  if (!action) return null;
  return <StudentActionModalContent key={action} {...props} action={action} />;
}

function StudentActionModalContent({
  action,
  saving,
  serverError,
  onClose,
  onSubmit,
}: StudentActionModalContentProps) {
  const [reason, setReason] = useState("");
  const [subscriptionNote, setSubscriptionNote] = useState("");
  const [localError, setLocalError] = useState<string | null>(null);

  const combinedLength = reason.trim().length + subscriptionNote.trim().length;
  const needsNote = action === "suspend";
  const warning =
    action === "suspend" || action === "block"
      ? "The student is signed out immediately."
      : action === "unblock"
        ? "The student can sign in again."
        : null;

  function submit() {
    const normalizedReason = stripControlCharacters(reason).trim();
    const normalizedNote = stripControlCharacters(subscriptionNote).trim();
    if (normalizedReason.length < 5 || normalizedReason.length > 500) {
      setLocalError("Reason must be between 5 and 500 characters.");
      return;
    }
    if (needsNote && normalizedReason.length + normalizedNote.length > 500) {
      setLocalError(
        "Reason and subscription note must be at most 500 characters together.",
      );
      return;
    }
    setLocalError(null);
    onSubmit(normalizedReason, needsNote ? normalizedNote : undefined);
  }

  return (
    <Modal
      open
      title={ACTION_LABELS[action]}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            variant={action === "block" ? "destructiveSolid" : "primary"}
            loading={saving}
            onClick={submit}
          >
            {ACTION_LABELS[action]}
          </Button>
        </>
      }
    >
      {warning && <p style={{ color: "var(--text-secondary)" }}>{warning}</p>}
      {action === "block" && (
        <p style={{ color: "var(--text-secondary)" }}>
          Blocking stops all access. Only the Super Admin can unblock.
        </p>
      )}
      <TextAreaField
        label="Reason"
        value={reason}
        onChange={(event) => setReason(event.target.value)}
        maxLength={500}
        helper={`${reason.trim().length} / ${needsNote ? 500 - subscriptionNote.trim().length : 500} characters`}
      />
      {needsNote && (
        <TextAreaField
          label="Subscription note (optional)"
          value={subscriptionNote}
          onChange={(event) => setSubscriptionNote(event.target.value)}
          maxLength={500}
          helper="Suspension doesn't change the subscription. Record any subscription decision here."
        />
      )}
      {needsNote && (
        <p aria-label="Combined character count">
          {combinedLength} / 500 characters
        </p>
      )}
      {(localError || serverError) && (
        <div role="alert">{localError ?? serverError}</div>
      )}
    </Modal>
  );
}
