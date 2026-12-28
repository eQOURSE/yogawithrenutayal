import type { ApiClient } from "@/core/network/apiClient";

export interface PermissionItem {
  readonly key: string;
  readonly group: string;
  readonly description: string;
}

export interface RoleRecord {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly permissions: readonly string[];
  readonly status: "active" | "archived";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface RoleInput {
  readonly name: string;
  readonly description: string;
  readonly permissions: readonly string[];
}

export const roleKeys = {
  all: ["admin", "roles"] as const,
  list: (status?: "active" | "archived") =>
    ["admin", "roles", "list", status ?? "all"] as const,
  permissions: ["admin", "roles", "permissions"] as const,
};

export function listPermissions(api: ApiClient) {
  return api.request<readonly PermissionItem[]>({
    method: "GET",
    path: "/admin/permissions",
  });
}

export function listRoles(api: ApiClient, status?: "active" | "archived") {
  return api.request<readonly RoleRecord[]>({
    method: "GET",
    path: "/admin/roles",
    query: status ? { status } : undefined,
  });
}

export function createRole(
  api: ApiClient,
  body: RoleInput,
  reauthToken: string,
) {
  return api.request<RoleRecord>({
    method: "POST",
    path: "/admin/roles",
    body,
    reauthToken,
  });
}

export function updateRole(
  api: ApiClient,
  id: string,
  body: Partial<RoleInput>,
  reauthToken: string,
) {
  return api.request<RoleRecord>({
    method: "PATCH",
    path: `/admin/roles/${id}`,
    body,
    reauthToken,
  });
}

export function archiveRole(api: ApiClient, id: string, reauthToken: string) {
  return api.request<RoleRecord>({
    method: "POST",
    path: `/admin/roles/${id}/archive`,
    reauthToken,
  });
}

export function restoreRole(api: ApiClient, id: string, reauthToken: string) {
  return api.request<RoleRecord>({
    method: "POST",
    path: `/admin/roles/${id}/restore`,
    reauthToken,
  });
}
