import type { ApiClient } from "@/core/network/apiClient";

export const STUDENT_STATUSES = [
  "active",
  "suspended",
  "blocked",
  "pending_deletion",
  "purged",
] as const;

export type StudentStatus = (typeof STUDENT_STATUSES)[number];

export interface StudentListItem {
  readonly id: string;
  readonly fullName?: string;
  readonly phoneNumber?: string;
  readonly status: StudentStatus;
  readonly createdAt: string;
  readonly lastSignInAt?: string;
}

export interface PolicyAcceptance {
  readonly type: string;
  readonly version: number;
  readonly acceptedAt: string;
  readonly source: string;
}

export interface StudentDetail extends StudentListItem {
  readonly email?: string;
  readonly dateOfBirth?: string;
  readonly gender?: "female" | "male" | "other";
  readonly purgedAt?: string;
  readonly purgeAfter?: string;
  readonly statusReason?: string;
  readonly statusChangedAt?: string;
  readonly statusChangedBy?: string;
  readonly subscriptionNote?: string;
  readonly acceptances?: readonly PolicyAcceptance[];
}

export interface StudentListResponse {
  readonly items: readonly StudentListItem[];
  readonly nextCursor?: string;
}

export interface StudentQuery {
  readonly q?: string;
  readonly phone?: string;
  readonly status?: StudentStatus;
  readonly limit?: number;
  readonly cursor?: string;
}

export interface SuspendInput {
  readonly reason: string;
  readonly subscriptionNote?: string;
}

export interface ReasonInput {
  readonly reason: string;
}

export const studentKeys = {
  all: ["admin", "students"] as const,
  list: (query: StudentQuery) => ["admin", "students", "list", query] as const,
  detail: (id: string) => ["admin", "students", "detail", id] as const,
};

export function listStudents(api: ApiClient, query: StudentQuery) {
  return api.request<StudentListResponse>({
    method: "GET",
    path: "/admin/students",
    query: query as Readonly<Record<string, string | number | undefined>>,
  });
}

export function getStudent(api: ApiClient, id: string) {
  return api.request<StudentDetail>({
    method: "GET",
    path: `/admin/students/${id}`,
  });
}

function mutateStudent(
  api: ApiClient,
  id: string,
  action: "suspend" | "lift-suspension" | "block" | "unblock",
  body: ReasonInput | SuspendInput,
  reauthToken: string,
) {
  return api.request<StudentDetail>({
    method: "POST",
    path: `/admin/students/${id}/${action}`,
    body,
    reauthToken,
  });
}

export const suspendStudent = (
  api: ApiClient,
  id: string,
  body: SuspendInput,
  reauthToken: string,
) => mutateStudent(api, id, "suspend", body, reauthToken);

export const liftSuspension = (
  api: ApiClient,
  id: string,
  body: ReasonInput,
  reauthToken: string,
) => mutateStudent(api, id, "lift-suspension", body, reauthToken);

export const blockStudent = (
  api: ApiClient,
  id: string,
  body: ReasonInput,
  reauthToken: string,
) => mutateStudent(api, id, "block", body, reauthToken);

export const unblockStudent = (
  api: ApiClient,
  id: string,
  body: ReasonInput,
  reauthToken: string,
) => mutateStudent(api, id, "unblock", body, reauthToken);
