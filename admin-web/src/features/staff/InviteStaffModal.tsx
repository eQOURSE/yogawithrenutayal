import { useState } from "react";
import type { RoleRecord } from "@/features/roles/api";
import type { InviteStaffInput } from "./api";
import {
  Button,
  Card,
  Checkbox,
  Modal,
  TextField,
} from "@/shared/ui/Primitives";
import uiStyles from "@/shared/ui/ui.module.css";

interface InviteStaffModalProps {
  readonly open: boolean;
  readonly activeRoles: readonly RoleRecord[];
  readonly saving: boolean;
  readonly serverError: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (values: InviteStaffInput) => void;
}

export function InviteStaffModal({
  open,
  activeRoles,
  saving,
  serverError,
  onClose,
  onSubmit,
}: InviteStaffModalProps) {
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [phoneNumber, setPhoneNumber] = useState("");
  const [roleIds, setRoleIds] = useState<readonly string[]>([]);
  const [localError, setLocalError] = useState<string | null>(null);

  function toggleRole(id: string) {
    setRoleIds((prev) =>
      prev.includes(id) ? prev.filter((r) => r !== id) : [...prev, id],
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const trimmedName = displayName.trim();
    const trimmedEmail = email.trim();
    const trimmedPhone = phoneNumber.trim();

    if (trimmedName.length < 1 || trimmedName.length > 100) {
      setLocalError("Full name must be between 1 and 100 characters.");
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setLocalError("Enter a valid work email address.");
      return;
    }
    if (!/^\+[1-9]\d{7,14}$/.test(trimmedPhone)) {
      setLocalError("Enter phone number in E.164 format (e.g. +919820451209).");
      return;
    }
    if (roleIds.length > 20) {
      setLocalError("Select at most 20 roles.");
      return;
    }

    onSubmit({
      displayName: trimmedName,
      email: trimmedEmail,
      phoneNumber: trimmedPhone,
      roleIds,
    });
  }

  return (
    <Modal
      open={open}
      title="Invite staff member"
      onClose={onClose}
      maxWidth={540}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="invite-staff-form"
            variant="primary"
            loading={saving}
          >
            Send invitation
          </Button>
        </>
      }
    >
      <form
        id="invite-staff-form"
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        {(localError || serverError) && (
          <div
            className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
            role="alert"
          >
            {localError ?? serverError}
          </div>
        )}

        <TextField
          label="Full name"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
          placeholder="e.g. Neha Kulkarni"
        />

        <TextField
          label="Work email"
          type="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="neha@yogawithrenutayal.com"
        />

        <TextField
          label="Phone number (E.164)"
          type="tel"
          value={phoneNumber}
          onChange={(e) => setPhoneNumber(e.target.value)}
          placeholder="+919820451209"
        />

        <div>
          <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 8 }}>
            Assign active roles (up to 20)
          </div>
          <Card variant="surface">
            {activeRoles.length === 0 ? (
              <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
                No active roles available.
              </span>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activeRoles.map((role) => (
                  <Checkbox
                    key={role.id}
                    label={role.name}
                    checked={roleIds.includes(role.id)}
                    onChange={() => toggleRole(role.id)}
                  />
                ))}
              </div>
            )}
          </Card>
        </div>

        <div className={`${uiStyles.alertBanner} ${uiStyles.alertMint}`}>
          Invited staff can sign in via Email & Password or Phone OTP once their
          account is provisioned.
        </div>
      </form>
    </Modal>
  );
}
