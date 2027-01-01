import type { ApiClient } from "@/core/network/apiClient";

export type TaxonomyStatus = "active" | "inactive";
export interface TaxonomyRecord {
  readonly id: string;
  readonly name: string;
  readonly order: number;
  readonly status: TaxonomyStatus;
  readonly createdAt: string;
  readonly updatedAt: string;
}
export type TaxonomyKind = "category" | "difficulty";

export interface MediaListItem {
  readonly id: string;
  readonly title: string;
  readonly category: { readonly id: string; readonly name: string };
  readonly difficulty: { readonly id: string; readonly name: string };
  readonly instructorName: string;
  readonly processingStatus:
    "awaiting_upload" | "uploading" | "processing" | "ready" | "failed";
  readonly durationSeconds?: number;
  readonly createdAt: string;
  readonly deletedAt?: string;
}
export interface MediaDetail extends MediaListItem {
  readonly description: string;
  readonly updatedAt: string;
  readonly createdBy: string;
  readonly archivedAt?: string;
}
export interface MediaListResponse {
  readonly items: readonly MediaListItem[];
  readonly nextCursor?: string | null;
}
export interface MediaFilters {
  readonly categoryId?: string;
  readonly difficultyId?: string;
  readonly processingStatus?: string;
  readonly q?: string;
  readonly limit?: number;
  readonly cursor?: string;
  readonly includeDeleted?: boolean;
}

const taxonomyPath = (kind: TaxonomyKind) =>
  kind === "category" ? "/admin/video-categories" : "/admin/difficulty-levels";

export const mediaKeys = {
  taxonomy: (kind: TaxonomyKind) => ["admin", "media", kind] as const,
  list: (filters: MediaFilters) => ["admin", "media", "list", filters] as const,
  detail: (id: string) => ["admin", "media", "detail", id] as const,
};

export function listTaxonomy(api: ApiClient, kind: TaxonomyKind) {
  return api.request<readonly TaxonomyRecord[]>({
    method: "GET",
    path: taxonomyPath(kind),
  });
}
export function createTaxonomy(
  api: ApiClient,
  kind: TaxonomyKind,
  body: { readonly name: string; readonly order: number },
) {
  return api.request<TaxonomyRecord>({
    method: "POST",
    path: taxonomyPath(kind),
    body,
  });
}
export function updateTaxonomy(
  api: ApiClient,
  kind: TaxonomyKind,
  id: string,
  body: { readonly name?: string; readonly order?: number },
) {
  return api.request<TaxonomyRecord>({
    method: "PATCH",
    path: `${taxonomyPath(kind)}/${id}`,
    body,
  });
}
export function setTaxonomyStatus(
  api: ApiClient,
  kind: TaxonomyKind,
  id: string,
  status: TaxonomyStatus,
) {
  return api.request<TaxonomyRecord>({
    method: "POST",
    path: `${taxonomyPath(kind)}/${id}/${status === "active" ? "reactivate" : "deactivate"}`,
  });
}

export function listMedia(api: ApiClient, filters: MediaFilters) {
  return api.request<MediaListResponse>({
    method: "GET",
    path: "/admin/media",
    query: { ...filters },
  });
}
export function getMedia(api: ApiClient, id: string) {
  return api.request<MediaDetail>({
    method: "GET",
    path: `/admin/media/${id}`,
  });
}
export function createMedia(api: ApiClient, body: Omit<MediaInput, "id">) {
  return api.request<MediaDetail>({
    method: "POST",
    path: "/admin/media",
    body,
  });
}
export function updateMedia(
  api: ApiClient,
  id: string,
  body: Partial<Omit<MediaInput, "id">>,
) {
  return api.request<MediaDetail>({
    method: "PATCH",
    path: `/admin/media/${id}`,
    body,
  });
}
export function deleteMedia(api: ApiClient, id: string, reauthToken: string) {
  return api.request<MediaDetail>({
    method: "DELETE",
    path: `/admin/media/${id}`,
    body: {},
    reauthToken,
  });
}
export interface MediaInput {
  readonly id?: string;
  readonly title: string;
  readonly description: string;
  readonly categoryId: string;
  readonly difficultyId: string;
  readonly instructorName: string;
}
