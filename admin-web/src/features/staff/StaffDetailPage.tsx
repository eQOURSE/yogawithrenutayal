import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { formatIst } from "@/core/clock";
import { listRoles, roleKeys, type RoleRecord } from "@/features/roles/api";
import {
  disableStaff,
  enableStaff,
  getStaffDetail,
  staffKeys,
  updateStaff,
  type StaffDetail,
} from "./api";
import {
  Button,
  Card,
  Checkbox,
  ConfirmDialog,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
  TextField,
} from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";
import uiStyles from "@/shared/ui/ui.module.css";

function StaffDetailEditor({
  api,
  staff,
  activeRoles,
  currentStaffId,
}: {
  readonly api: ApiClient;
  readonly staff: StaffDetail;
  readonly activeRoles: readonly RoleRecord[];
  readonly currentStaffId: string;
}) {
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();

  const [displayName, setDisplayName] = useState(staff.displayName);
  const [selectedRoleIds, setSelectedRoleIds] = useState<readonly string[]>(
    staff.roleIds,
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmToggleOpen, setConfirmToggleOpen] = useState(false);

  function toggleRole(roleId: string) {
    setSelectedRoleIds((prev) =>
      prev.includes(roleId)
        ? prev.filter((r) => r !== roleId)
        : [...prev, roleId],
    );
  }

  async function handleSaveChanges(e: React.FormEvent) {
    e.preventDefault();
    setFormError(null);
    const trimmed = displayName.trim();
    if (trimmed.length < 1 || trimmed.length > 100) {
      setFormError("Display name must be between 1 and 100 characters.");
      return;
    }
    if (selectedRoleIds.length > 20) {
      setFormError("Select at most 20 roles.");
      return;
    }

    const result = await run((reauthToken) =>
      updateStaff(
        api,
        staff.id,
        { displayName: trimmed, roleIds: selectedRoleIds },
        reauthToken,
      ),
    );
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "ROLE_NOT_FOUND") {
        void queryClient.invalidateQueries({ queryKey: roleKeys.all });
      }
      setFormError(result.error.userMessage);
      return;
    }

    pushToast("Staff profile and roles updated.");
    await queryClient.invalidateQueries({ queryKey: staffKeys.all });
  }

  async function handleDisableOrEnable() {
    const isCurrentlyActive = staff.status === "active";
    const result = await run((reauthToken) =>
      isCurrentlyActive
        ? disableStaff(api, staff.id, reauthToken)
        : enableStaff(api, staff.id, reauthToken),
    );
    setConfirmToggleOpen(false);
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      pushToast(result.error.userMessage, "error");
      return;
    }
    pushToast(
      isCurrentlyActive ? "Staff account disabled." : "Staff account enabled.",
    );
    await queryClient.invalidateQueries({ queryKey: staffKeys.all });
  }

  const canToggleStatus = !staff.isSuperAdmin && staff.id !== currentStaffId;
  const effectivePermissions = Array.from(
    new Set(
      activeRoles
        .filter((r) => selectedRoleIds.includes(r.id))
        .flatMap((r) => r.permissions),
    ),
  );

  return (
    <>
      <PageHeader
        title={staff.displayName}
        subtitle={`Staff ID: ${staff.id}`}
        actions={
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <StatusBadge tone={staff.status === "active" ? "mint" : "warning"}>
              {staff.status === "active" ? "Active" : "Disabled"}
            </StatusBadge>
            {staff.isOwner && <StatusBadge tone="peach">Owner</StatusBadge>}
            {staff.isSuperAdmin && (
              <StatusBadge tone="mint">Super Admin</StatusBadge>
            )}
            {canToggleStatus && (
              <Button
                variant={
                  staff.status === "active" ? "destructive" : "secondary"
                }
                onClick={() => setConfirmToggleOpen(true)}
              >
                {staff.status === "active"
                  ? "Disable Account"
                  : "Enable Account"}
              </Button>
            )}
          </div>
        }
      />

      <div
        style={{
          display: "grid",
          gridTemplateColumns: "1fr 1fr",
          gap: 20,
          marginBottom: 20,
        }}
      >
        <Card>
          <h3 style={{ fontSize: 16, marginBottom: 14 }}>
            Contact & Sign-in Credentials
          </h3>
          <dl
            style={{
              margin: 0,
              display: "grid",
              gridTemplateColumns: "140px 1fr",
              rowGap: 12,
              columnGap: 12,
              fontSize: 14,
            }}
          >
            <dt style={{ color: "var(--text-muted)" }}>Work Email</dt>
            <dd style={{ margin: 0, fontWeight: 500 }}>
              {staff.email ?? "Not provided"}
            </dd>

            <dt style={{ color: "var(--text-muted)" }}>Phone Number</dt>
            <dd style={{ margin: 0, fontWeight: 500 }}>{staff.phoneNumber}</dd>

            <dt style={{ color: "var(--text-muted)" }}>Last Sign-in</dt>
            <dd style={{ margin: 0 }}>
              {staff.lastSignInAt
                ? formatIst(staff.lastSignInAt)
                : "Never signed in"}
            </dd>
          </dl>
        </Card>

        <Card>
          <h3 style={{ fontSize: 16, marginBottom: 14 }}>
            Profile & Role Assignments
          </h3>
          <form
            onSubmit={handleSaveChanges}
            style={{ display: "flex", flexDirection: "column", gap: 14 }}
          >
            {formError && (
              <div
                className={`${uiStyles.alertBanner} ${uiStyles.alertError}`}
                role="alert"
              >
                {formError}
              </div>
            )}

            <TextField
              label="Display name"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />

            <div>
              <div style={{ fontSize: 14, fontWeight: 500, marginBottom: 8 }}>
                Assigned Roles
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {activeRoles.map((role) => (
                  <Checkbox
                    key={role.id}
                    label={role.name}
                    checked={selectedRoleIds.includes(role.id)}
                    onChange={() => toggleRole(role.id)}
                  />
                ))}
              </div>
            </div>

            <div>
              <Button type="submit" variant="primary" loading={isPending}>
                Save Role Changes
              </Button>
            </div>
          </form>
        </Card>
      </div>

      <Card variant="surface">
        <h3 style={{ fontSize: 15, marginBottom: 10 }}>
          Effective Permissions Summary
        </h3>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {effectivePermissions.length > 0 ? (
            effectivePermissions.map((perm) => (
              <StatusBadge key={perm} tone="mint">
                {perm}
              </StatusBadge>
            ))
          ) : (
            <span style={{ fontSize: 13, color: "var(--text-muted)" }}>
              No role permissions assigned.
            </span>
          )}
        </div>
      </Card>

      <ConfirmDialog
        open={confirmToggleOpen}
        title={
          staff.status === "active"
            ? "Disable staff account?"
            : "Enable staff account?"
        }
        description={
          staff.status === "active"
            ? `Disabling ${staff.displayName} ends active admin sessions and blocks future sign-ins until re-enabled.`
            : `Enabling ${staff.displayName} restores admin sign-in access with their assigned roles.`
        }
        confirmLabel={
          staff.status === "active" ? "Disable Account" : "Enable Account"
        }
        destructive={staff.status === "active"}
        loading={isPending}
        onCancel={() => setConfirmToggleOpen(false)}
        onConfirm={() => void handleDisableOrEnable()}
      />
    </>
  );
}

export function StaffDetailPage({
  api,
  currentStaffId,
}: {
  readonly api: ApiClient;
  readonly currentStaffId: string;
}) {
  const { id = "" } = useParams<{ id: string }>();

  const detailQuery = useQuery({
    queryKey: staffKeys.detail(id),
    queryFn: () => getStaffDetail(api, id),
    enabled: Boolean(id),
  });

  const rolesQuery = useQuery({
    queryKey: roleKeys.list("active"),
    queryFn: () => listRoles(api, "active"),
  });

  const err = detailQuery.error as SafeApiError | null;
  const staff = detailQuery.data;

  return (
    <div>
      <div
        style={{
          marginBottom: 12,
          fontSize: 13,
          color: "var(--text-secondary)",
        }}
      >
        <Link
          to="/staff"
          style={{ color: "var(--brand-primary)", fontWeight: 500 }}
        >
          Staff Directory
        </Link>{" "}
        / {staff?.displayName ?? id}
      </div>

      {detailQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : err || !staff ? (
        <ErrorState
          message={err?.userMessage ?? "Staff member not found."}
          requestId={err?.requestId}
          onRetry={() => void detailQuery.refetch()}
        />
      ) : (
        <StaffDetailEditor
          key={`${staff.id}:${staff.displayName}:${staff.roleIds.join(",")}`}
          api={api}
          staff={staff}
          activeRoles={rolesQuery.data ?? []}
          currentStaffId={currentStaffId}
        />
      )}
    </div>
  );
}
