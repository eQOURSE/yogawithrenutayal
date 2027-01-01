import { useState } from "react";
import type { PermissionItem, RoleInput, RoleRecord } from "./api";
import {
  Button,
  Card,
  Checkbox,
  Modal,
  TextAreaField,
  TextField,
} from "@/shared/ui/Primitives";
import uiStyles from "@/shared/ui/ui.module.css";

interface RoleFormModalProps {
  readonly open: boolean;
  readonly role: RoleRecord | null;
  readonly permissions: readonly PermissionItem[];
  readonly saving: boolean;
  readonly serverError: string | null;
  readonly nameError: string | null;
  readonly onClose: () => void;
  readonly onSubmit: (values: RoleInput) => void;
}

export function RoleFormModal({
  open,
  role,
  permissions,
  saving,
  serverError,
  nameError,
  onClose,
  onSubmit,
}: RoleFormModalProps) {
  const [name, setName] = useState(role?.name ?? "");
  const [description, setDescription] = useState(role?.description ?? "");
  const [selected, setSelected] = useState<readonly string[]>(
    role?.permissions ?? [],
  );
  const [localError, setLocalError] = useState<string | null>(null);

  const groups = permissions.reduce<Record<string, PermissionItem[]>>(
    (acc, item) => {
      const list = acc[item.group] ?? [];
      list.push(item);
      acc[item.group] = list;
      return acc;
    },
    {},
  );

  function togglePermission(key: string) {
    setSelected((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLocalError(null);
    const trimmedName = name.trim();
    const trimmedDesc = description.trim();
    if (trimmedName.length < 2 || trimmedName.length > 60) {
      setLocalError("Role name must be between 2 and 60 characters.");
      return;
    }
    if (trimmedDesc.length > 200) {
      setLocalError("Description cannot exceed 200 characters.");
      return;
    }
    if (selected.length === 0) {
      setLocalError("Select at least one permission.");
      return;
    }
    onSubmit({
      name: trimmedName,
      description: trimmedDesc,
      permissions: selected,
    });
  }

  return (
    <Modal
      open={open}
      title={role ? `Edit Role — ${role.name}` : "Create Role"}
      onClose={onClose}
      maxWidth={700}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            type="submit"
            form="role-form"
            variant="primary"
            loading={saving}
          >
            Save Role
          </Button>
        </>
      }
    >
      <form
        id="role-form"
        onSubmit={handleSubmit}
        style={{ display: "flex", flexDirection: "column", gap: 16 }}
      >
        {(serverError || localError) && (
          <div
            className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
            role="alert"
          >
            {localError ?? serverError}
          </div>
        )}

        <TextField
          label="Role name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={nameError ?? undefined}
          placeholder="e.g. Content & Media Manager"
        />

        <TextAreaField
          label="Description"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Short summary of what this role manages (max 200 chars)"
          style={{ minHeight: 80 }}
        />

        <div>
          <div
            style={{
              fontSize: 14,
              fontWeight: 600,
              marginBottom: 10,
              color: "var(--text-primary)",
            }}
          >
            Permissions by Area
          </div>
          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fill, minmax(280px, 1fr))",
              gap: 12,
            }}
          >
            {Object.entries(groups).map(([group, items]) => (
              <Card key={group} variant="surface">
                <div
                  style={{
                    fontSize: 13,
                    fontWeight: 600,
                    color: "var(--brand-primary)",
                    marginBottom: 10,
                  }}
                >
                  {group}
                </div>
                <div
                  style={{ display: "flex", flexDirection: "column", gap: 8 }}
                >
                  {items.map((item) => (
                    <Checkbox
                      key={item.key}
                      label={`${item.key} — ${item.description}`}
                      checked={selected.includes(item.key)}
                      onChange={() => togglePermission(item.key)}
                    />
                  ))}
                </div>
              </Card>
            ))}
          </div>
        </div>
      </form>
    </Modal>
  );
}
