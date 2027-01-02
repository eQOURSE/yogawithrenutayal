import { useState } from "react";
import { Link } from "react-router-dom";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import type { ApiClient } from "@/core/network/apiClient";
import { SafeApiError } from "@/core/errors/ApiError";
import { useSensitiveAction } from "@/core/auth/sensitiveActionContext";
import { formatIst } from "@/core/clock";
import { listRoles, roleKeys } from "@/features/roles/api";
import {
  inviteStaff,
  listStaff,
  staffKeys,
  type InviteStaffInput,
} from "./api";
import { InviteStaffModal } from "./InviteStaffModal";
import {
  Button,
  EmptyState,
  ErrorState,
  LoadingSkeleton,
  PageHeader,
  StatusBadge,
} from "@/shared/ui/Primitives";
import { useToast } from "@/shared/ui/toastContext";
import { PlusIcon, UsersIcon } from "@/shared/ui/Icons";
import uiStyles from "@/shared/ui/ui.module.css";

export function StaffListPage({ api }: { readonly api: ApiClient }) {
  const queryClient = useQueryClient();
  const { run, isPending } = useSensitiveAction();
  const { pushToast } = useToast();

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<
    "all" | "active" | "disabled"
  >("all");
  const [roleFilter, setRoleFilter] = useState<string>("all");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteError, setInviteError] = useState<string | null>(null);

  const rolesQuery = useQuery({
    queryKey: roleKeys.list("active"),
    queryFn: () => listRoles(api, "active"),
  });

  const staffQuery = useInfiniteQuery({
    queryKey: staffKeys.list({}),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      listStaff(
        api,
        pageParam ? { cursor: pageParam, limit: 25 } : { limit: 25 },
      ),
    getNextPageParam: (lastPage) =>
      lastPage.nextCursor && lastPage.nextCursor.length > 0
        ? lastPage.nextCursor
        : undefined,
  });

  const roleMap = new Map(
    (rolesQuery.data ?? []).map((role) => [role.id, role.name]),
  );

  const allItems = staffQuery.data?.pages.flatMap((p) => p.items) ?? [];
  const filtered = allItems.filter((item) => {
    const matchesSearch =
      item.displayName.toLowerCase().includes(search.trim().toLowerCase()) ||
      item.id.toLowerCase().includes(search.trim().toLowerCase());
    const matchesStatus =
      statusFilter === "all" || item.status === statusFilter;
    const matchesRole =
      roleFilter === "all" || item.roleIds.includes(roleFilter);
    return matchesSearch && matchesStatus && matchesRole;
  });

  async function handleInvite(values: InviteStaffInput) {
    setInviteError(null);
    const result = await run((reauthToken) =>
      inviteStaff(api, values, reauthToken),
    );
    if (result.status === "cancelled") return;
    if (result.status === "error") {
      if (result.error.code === "ROLE_NOT_FOUND") {
        void queryClient.invalidateQueries({ queryKey: roleKeys.all });
      }
      setInviteError(result.error.userMessage);
      return;
    }
    pushToast("Staff member invited.");
    setInviteOpen(false);
    await queryClient.invalidateQueries({ queryKey: staffKeys.all });
  }

  const err = staffQuery.error as SafeApiError | null;

  return (
    <div>
      <PageHeader
        title="Staff Directory"
        subtitle="Manage admin team accounts and role assignments. Contact details are shown only on individual staff records."
        actions={
          <Button
            variant="primary"
            onClick={() => {
              setInviteError(null);
              setInviteOpen(true);
            }}
          >
            <PlusIcon size={18} />
            <span>Invite Staff</span>
          </Button>
        }
      />

      <div
        style={{
          display: "flex",
          gap: 12,
          marginBottom: 16,
          flexWrap: "wrap",
          alignItems: "center",
        }}
      >
        <input
          type="search"
          aria-label="Search staff"
          placeholder="Search by staff name or ID…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className={uiStyles.input}
          style={{ maxWidth: 300, minHeight: 42 }}
        />

        <select
          aria-label="Filter by status"
          value={statusFilter}
          onChange={(e) =>
            setStatusFilter(e.target.value as "all" | "active" | "disabled")
          }
          className={uiStyles.select}
          style={{ maxWidth: 180, minHeight: 42 }}
        >
          <option value="all">All statuses</option>
          <option value="active">Active</option>
          <option value="disabled">Disabled</option>
        </select>

        <select
          aria-label="Filter by role"
          value={roleFilter}
          onChange={(e) => setRoleFilter(e.target.value)}
          className={uiStyles.select}
          style={{ maxWidth: 220, minHeight: 42 }}
        >
          <option value="all">All roles</option>
          {(rolesQuery.data ?? []).map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </select>
      </div>

      {staffQuery.isLoading ? (
        <LoadingSkeleton rows={5} />
      ) : err ? (
        <ErrorState
          message={err.userMessage}
          requestId={err.requestId}
          onRetry={() => void staffQuery.refetch()}
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          title="No matching staff members"
          description="Try clearing your filters or invite a new staff member."
          icon={<UsersIcon size={24} />}
        />
      ) : (
        <>
          <div className={uiStyles.tableWrap}>
            <table className={uiStyles.table}>
              <thead>
                <tr>
                  <th>Staff Name & ID</th>
                  <th>Assigned Roles</th>
                  <th>Status</th>
                  <th>Last Sign-in (IST)</th>
                  <th style={{ textAlign: "right" }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{item.displayName}</div>
                      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
                        {item.id}
                      </div>
                    </td>
                    <td>
                      <div
                        style={{ display: "flex", gap: 6, flexWrap: "wrap" }}
                      >
                        {item.isOwner && (
                          <StatusBadge tone="peach">Owner</StatusBadge>
                        )}
                        {item.isSuperAdmin && (
                          <StatusBadge tone="mint">Super Admin</StatusBadge>
                        )}
                        {item.roleIds.map((rid) => (
                          <StatusBadge key={rid} tone="mint">
                            {roleMap.get(rid) ?? rid}
                          </StatusBadge>
                        ))}
                        {!item.isOwner &&
                          !item.isSuperAdmin &&
                          item.roleIds.length === 0 && (
                            <span
                              style={{
                                fontSize: 12,
                                color: "var(--text-muted)",
                              }}
                            >
                              No roles
                            </span>
                          )}
                      </div>
                    </td>
                    <td>
                      <StatusBadge
                        tone={item.status === "active" ? "mint" : "warning"}
                      >
                        {item.status === "active" ? "Active" : "Disabled"}
                      </StatusBadge>
                    </td>
                    <td
                      style={{ fontSize: 13, color: "var(--text-secondary)" }}
                    >
                      {item.lastSignInAt
                        ? formatIst(item.lastSignInAt)
                        : "Never"}
                    </td>
                    <td style={{ textAlign: "right" }}>
                      <Link
                        to={`/staff/${item.id}`}
                        style={{
                          color: "var(--brand-primary)",
                          fontWeight: 600,
                          fontSize: 13,
                        }}
                      >
                        View details
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {staffQuery.hasNextPage && (
            <div
              style={{
                marginTop: 16,
                display: "flex",
                justifyContent: "center",
              }}
            >
              <Button
                variant="secondary"
                loading={staffQuery.isFetchingNextPage}
                onClick={() => void staffQuery.fetchNextPage()}
              >
                Load more staff
              </Button>
            </div>
          )}
        </>
      )}

      {inviteOpen && (
        <InviteStaffModal
          open={inviteOpen}
          activeRoles={rolesQuery.data ?? []}
          saving={isPending}
          serverError={inviteError}
          onClose={() => setInviteOpen(false)}
          onSubmit={handleInvite}
        />
      )}
    </div>
  );
}
