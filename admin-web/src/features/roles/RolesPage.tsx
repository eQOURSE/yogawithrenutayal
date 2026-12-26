import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { formatIst } from "@/core/clock";
import {
  archiveRole,
  createRole,
  listPermissions,
  listRoles,
  restoreRole,
  roleKeys,
  updateRole,
  type RoleInput,
  type RoleRecord,
} from "./api";
import { RoleFormModal } from "./RoleFormModal";
import {
  Button,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";
import { PlusIcon, ShieldIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

export function RolesPage({ api }: { readonly api: ApiClient }) {
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();

  const [statusTab, setStatusTab] = useState<"active" | "archived">("active");
  const [search, setSearch] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRole, setEditingRole] = useState<RoleRecord | null>(null);
  const [formServerError, setFormServerError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<{
    readonly role: RoleRecord;
    readonly mode: "archive" | "restore";
  } | null>(null);

  const rolesQuery = useQuery({
    queryKey: roleKeys.list(statusTab),
    queryFn: () => listRoles(api, statusTab),
  });

  const permissionsQuery = useQuery({
    queryKey: roleKeys.permissions,
    queryFn: () => listPermissions(api),
  });

  const filteredRoles = (rolesQuery.data ?? []).filter(
    (r) =>
      r.name.toLowerCase().includes(search.trim().toLowerCase()) ||
      r.description.toLowerCase().includes(search.trim().toLowerCase()),
  );

  async function handleSaveRole(values: RoleInput) {
    setFormServerError(null);
    setNameError(null);
    const result = await run((reauthToken) =>
      editingRole
        ? updateRole(api, editingRole.id, values, reauthToken)
        : createRole(api, values, reauthToken),
    );

    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "ROLE_NAME_TAKEN") {
        setNameError(result.error.userMessage);
        return;
      }
      if (result.error.code === "ROLE_ARCHIVED") {
        void queryClient.invalidateQueries({ queryKey: roleKeys.all });
      }
      setFormServerError(result.error.userMessage);
      return;
    }

    pushToast(editingRole ? "Role updated." : "Role created.");
    setModalOpen(false);
    setEditingRole(null);
    await queryClient.invalidateQueries({ queryKey: roleKeys.all });
  }

  async function handleArchiveOrRestore() {
    if (!confirmTarget) return;
    const { role, mode } = confirmTarget;
    const result = await run((reauthToken) =>
      mode === "archive"
        ? archiveRole(api, role.id, reauthToken)
        : restoreRole(api, role.id, reauthToken),
    );
    setConfirmTarget(null);
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      pushToast(result.error.userMessage, "error");
      await queryClient.invalidateQueries({ queryKey: roleKeys.all });
      return;
    }
    pushToast(mode === "archive" ? "Role archived." : "Role restored.");
    await queryClient.invalidateQueries({ queryKey: roleKeys.all });
  }

  const err = rolesQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="Roles & Permissions"
        subtitle="Define staff roles and grouped module permissions. System Owner access is managed separately."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setEditingRole(null);
              setFormServerError(null);
              setNameError(null);
              setModalOpen(true);
            }}
          >
            <PlusIcon size={18} />
            <span>Create Role</span>
          </Button>
        }
      />

      <div
        style={{
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          marginBottom: 16,
          flexWrap: "wrap",
        }}
      >
        <div
          role="tablist"
          aria-label="Role status"
          style={{
            display: "inline-flex",
            gap: 6,
            background: "var(--bg-surface)",
            padding: 4,
            borderRadius: 12,
            border: "1px solid var(--border-subtle)",
          }}
        >
          {(["active", "archived"] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={statusTab === tab}
              onClick={() => setStatusTab(tab)}
              style={{
                minHeight: 38,
                padding: "0 16px",
                borderRadius: 9,
                border: "none",
                cursor: "pointer",
                fontWeight: 600,
                fontSize: 13,
                textTransform: "capitalize",
                background:
                  statusTab === tab ? "var(--brand-secondary)" : "transparent",
                color:
                  statusTab === tab
                    ? "var(--brand-primary)"
                    : "var(--text-secondary)",
              }}
            >
              {tab}
            </button>
          ))}
        </div>

        <input
          type="search"
          aria-label="Search roles"
          placeholder="Search roles by name or description…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={uiStyles.input}
          style={{ maxWidth: 320, minHeight: 42 }}
        />
      </div>

      {rolesQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : err ? (
        <ErrorState
          message={err.userMessage}
          requestId={err.requestId}
          onRetry={() => void rolesQuery.refetch()}
        />
      ) : filteredRoles.length === 0 ? (
        <EmptyState
          title={`No ${statusTab} roles`}
          description="Create a role to assign module permissions to staff members."
          icon={<ShieldIcon size={24} />}
        />
      ) : (
        <div className={uiStyles.tableWrap}>
          <table className={uiStyles.table}>
            <thead>
              <tr>
                <th>Role Name</th>
                <th>Description</th>
                <th>Permissions</th>
                <th>Status</th>
                <th>Updated (IST)</th>
                <th style={{ textAlign: "right" }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {filteredRoles.map((role) => (
                <tr key={role.id}>
                  <td style={{ fontWeight: 600 }}>{role.name}</td>
                  <td style={{ color: "var(--text-secondary)", maxWidth: 320 }}>
                    {role.description || "—"}
                  </td>
                  <td>
                    <StatusBadge tone="mint">
                      {role.permissions.length} permissions
                    </StatusBadge>
                  </td>
                  <td>
                    <StatusBadge
                      tone={role.status === "active" ? "mint" : "neutral"}
                    >
                      {role.status === "active" ? "Active" : "Archived"}
                    </StatusBadge>
                  </td>
                  <td style={{ fontSize: 13, color: "var(--text-secondary)" }}>
                    {formatIst(role.updatedAt)}
                  </td>
                  <td style={{ textAlign: "right" }}>
                    <div
                      style={{
                        display: "inline-flex",
                        gap: 8,
                        justifyContent: "flex-end",
                      }}
                    >
                      {role.status === "active" ? (
                        <>
                          <Button
                            variant="secondary"
                            compact
                            onClick={() => {
                              setEditingRole(role);
                              setFormServerError(null);
                              setNameError(null);
                              setModalOpen(true);
                            }}
                          >
                            Edit
                          </Button>
                          <Button
                            variant="destructive"
                            compact
                            onClick={() =>
                              setConfirmTarget({ role, mode: "archive" })
                            }
                          >
                            Archive
                          </Button>
                        </>
                      ) : (
                        <Button
                          variant="secondary"
                          compact
                          onClick={() =>
                            setConfirmTarget({ role, mode: "restore" })
                          }
                        >
                          Restore
                        </Button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <RoleFormModal
          key={editingRole?.id ?? "new"}
          open={modalOpen}
          role={editingRole}
          permissions={permissionsQuery.data ?? []}
          saving={isPending}
          serverError={formServerError}
          nameError={nameError}
          onClose={() => {
            setModalOpen(false);
            setEditingRole(null);
          }}
          onSubmit={handleSaveRole}
        />
      )}

      <ConfirmDialog
        open={Boolean(confirmTarget)}
        title={
          confirmTarget?.mode === "archive" ? "Archive role?" : "Restore role?"
        }
        description={
          confirmTarget?.mode === "archive"
            ? `Archiving "${confirmTarget.role.name}" keeps historical records intact and prevents new assignments.`
            : `Restoring "${confirmTarget?.role.name}" makes it available for staff assignments again.`
        }
        confirmLabel={confirmTarget?.mode === "archive" ? "Archive" : "Restore"}
        destructive={confirmTarget?.mode === "archive"}
        loading={isPending}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => void handleArchiveOrRestore()}
      />
    </div>
  );
}
