import type { ApiClient } from "@/core/network/apiClient";

export interface AuditEventItem {
  readonly id: string;
  readonly seq: number;
  readonly at: string;
  readonly actor: {
    readonly type: string;
    readonly staffId?: string;
  };
  readonly action: string;
  readonly target: {
    readonly type: string;
    readonly id: string;
  };
  readonly reason?: string;
  readonly metadata: Readonly<
    Record<string, string | number | boolean | null>
  >;
  readonly hash: string;
  readonly prevHash: string;
}

export interface AuditListResponse {
  readonly items: readonly AuditEventItem[];
  readonly nextCursor?: string;
}

export interface AuditQueryFilters {
  readonly action?: string;
  readonly actorStaffId?: string;
  readonly targetType?: string;
  readonly targetId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly limit?: number;
  readonly cursor?: string;
}

export const auditKeys = {
  all: ["admin", "audit-events"] as const,
  list: (filters: AuditQueryFilters) =>
    ["admin", "audit-events", "list", filters] as const,
};

export function listAuditEvents(api: ApiClient, filters: AuditQueryFilters) {
  return api.request<AuditListResponse>({
    method: "GET",
    path: "/admin/audit-events",
    query: {
      action: filters.action,
      actorStaffId: filters.actorStaffId,
      targetType: filters.targetType,
      targetId: filters.targetId,
      from: filters.from,
      to: filters.to,
      limit: filters.limit ?? 50,
      cursor: filters.cursor,
    },
  });
}
