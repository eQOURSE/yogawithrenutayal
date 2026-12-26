import type { ApiClient } from "@/core/network/apiClient";

export interface StaffListItem {
  readonly id: string;
  readonly displayName: string;
  readonly status: "active" | "disabled";
  readonly isSuperAdmin: boolean;
  readonly isOwner: boolean;
  readonly roleIds: readonly string[];
  readonly lastSignInAt?: string;
}

export interface StaffDetail extends StaffListItem {
  readonly phoneNumber: string;
  readonly email?: string;
}

export interface StaffListResponse {
  readonly items: readonly StaffListItem[];
  readonly nextCursor?: string;
}

export interface InviteStaffInput {
  readonly displayName: string;
  readonly phoneNumber: string;
  readonly email: string;
  readonly roleIds: readonly string[];
}

export interface UpdateStaffInput {
  readonly displayName?: string;
  readonly roleIds?: readonly string[];
}

export const staffKeys = {
  all: ["admin", "staff"] as const,
  list: (filters: Readonly<{ status?: string; roleId?: string }>) =>
    ["admin", "staff", "list", filters] as const,
  detail: (id: string) => ["admin", "staff", "detail", id] as const,
};

export function listStaff(
  api: ApiClient,
  query?: { readonly limit?: number; readonly cursor?: string },
) {
  return api.request<StaffListResponse>({
    method: "GET",
    path: "/admin/staff",
    query,
  });
}

export function getStaffDetail(api: ApiClient, id: string) {
  return api.request<StaffDetail>({
    method: "GET",
    path: `/admin/staff/${id}`,
  });
}

export function inviteStaff(
  api: ApiClient,
  body: InviteStaffInput,
  reauthToken: string,
) {
  return api.request<StaffDetail>({
    method: "POST",
    path: "/admin/staff",
    body,
    reauthToken,
  });
}

export function updateStaff(
  api: ApiClient,
  id: string,
  body: UpdateStaffInput,
  reauthToken: string,
) {
  return api.request<StaffDetail>({
    method: "PATCH",
    path: `/admin/staff/${id}`,
    body,
    reauthToken,
  });
}

export function disableStaff(
  api: ApiClient,
  id: string,
  reauthToken: string,
) {
  return api.request<StaffDetail>({
    method: "POST",
    path: `/admin/staff/${id}/disable`,
    reauthToken,
  });
}

export function enableStaff(
  api: ApiClient,
  id: string,
  reauthToken: string,
) {
  return api.request<StaffDetail>({
    method: "POST",
    path: `/admin/staff/${id}/enable`,
    reauthToken,
  });
}
