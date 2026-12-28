import type { ApiClient } from "@/core/network/apiClient";

export type FaqStatus = "draft" | "published" | "archived";
export type FaqAction = "publish" | "unpublish" | "archive";

export function availableFaqActions(status: FaqStatus): readonly FaqAction[] {
  switch (status) {
    case "draft":
      return ["publish", "archive"];
    case "published":
      return ["unpublish", "archive"];
    case "archived":
      return [];
  }
}

export interface FaqCategoryRecord {
  readonly id: string;
  readonly name: string;
  readonly order: number;
  readonly status: "active" | "archived";
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface FaqRecord {
  readonly id: string;
  readonly categoryId: string;
  readonly question: string;
  readonly answer: string;
  readonly order: number;
  readonly status: FaqStatus;
  readonly publishedAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export const POLICY_TYPES = [
  "terms",
  "privacy",
  "refund",
  "health_disclaimer",
  "parental_consent",
] as const;

export type PolicyType = (typeof POLICY_TYPES)[number];

export const POLICY_TYPE_LABELS: Readonly<Record<PolicyType, string>> = {
  terms: "Terms of Service",
  privacy: "Privacy Policy",
  refund: "Refund & Cancellation Policy",
  health_disclaimer: "Yoga Safety & Medical Disclaimer",
  parental_consent: "Parental Consent Policy",
};

export interface PolicyMetadataRecord {
  readonly type: PolicyType;
  readonly version: number;
  readonly title: string;
  readonly status: "draft" | "published" | "superseded";
  readonly publishedAt?: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface PolicyDraftRecord extends PolicyMetadataRecord {
  readonly body: string;
}

export interface PublishedPolicyRecord {
  readonly type: PolicyType;
  readonly version: number;
  readonly title: string;
  readonly body: string;
  readonly publishedAt: string;
}

export const contentKeys = {
  faqCategories: ["admin", "faq-categories"] as const,
  faqs: (filters: Readonly<{ categoryId?: string; status?: string }>) =>
    ["admin", "faqs", "list", filters] as const,
  allFaqs: ["admin", "faqs"] as const,
  policies: ["admin", "policies", "list"] as const,
  policyVersion: (type: PolicyType, version: number) =>
    ["admin", "policies", "version", type, version] as const,
};

export function listFaqCategories(api: ApiClient) {
  return api.request<readonly FaqCategoryRecord[]>({
    method: "GET",
    path: "/admin/faq-categories",
  });
}

export function createFaqCategory(
  api: ApiClient,
  body: { readonly name: string; readonly order: number },
  reauthToken: string,
) {
  return api.request<FaqCategoryRecord>({
    method: "POST",
    path: "/admin/faq-categories",
    body,
    reauthToken,
  });
}

export function updateFaqCategory(
  api: ApiClient,
  id: string,
  body: { readonly name?: string; readonly order?: number },
  reauthToken: string,
) {
  return api.request<FaqCategoryRecord>({
    method: "PATCH",
    path: `/admin/faq-categories/${id}`,
    body,
    reauthToken,
  });
}

export function archiveFaqCategory(
  api: ApiClient,
  id: string,
  reauthToken: string,
) {
  return api.request<FaqCategoryRecord>({
    method: "POST",
    path: `/admin/faq-categories/${id}/archive`,
    reauthToken,
  });
}

export function restoreFaqCategory(
  api: ApiClient,
  id: string,
  reauthToken: string,
) {
  return api.request<FaqCategoryRecord>({
    method: "POST",
    path: `/admin/faq-categories/${id}/restore`,
    reauthToken,
  });
}

export function listFaqs(
  api: ApiClient,
  filters: { readonly categoryId?: string; readonly status?: string },
) {
  return api.request<readonly FaqRecord[]>({
    method: "GET",
    path: "/admin/faqs",
    query: filters,
  });
}

export function createFaq(
  api: ApiClient,
  body: {
    readonly categoryId: string;
    readonly question: string;
    readonly answer: string;
    readonly order: number;
  },
  reauthToken: string,
) {
  return api.request<FaqRecord>({
    method: "POST",
    path: "/admin/faqs",
    body,
    reauthToken,
  });
}

export function updateFaq(
  api: ApiClient,
  id: string,
  body: {
    readonly categoryId?: string;
    readonly question?: string;
    readonly answer?: string;
    readonly order?: number;
  },
  reauthToken: string,
) {
  return api.request<FaqRecord>({
    method: "PATCH",
    path: `/admin/faqs/${id}`,
    body,
    reauthToken,
  });
}

export function transitionFaq(
  api: ApiClient,
  id: string,
  action: FaqAction,
  reauthToken: string,
) {
  return api.request<FaqRecord>({
    method: "POST",
    path: `/admin/faqs/${id}/${action}`,
    reauthToken,
  });
}

export function listPolicies(api: ApiClient) {
  return api.request<readonly PolicyMetadataRecord[]>({
    method: "GET",
    path: "/admin/policies",
  });
}

export function getPolicyVersion(
  api: ApiClient,
  type: PolicyType,
  version: number,
) {
  return api.request<PublishedPolicyRecord>({
    method: "GET",
    path: `/admin/policies/${type}/versions/${version}`,
  });
}

export function createPolicyDraft(
  api: ApiClient,
  type: PolicyType,
  body: {
    readonly fromCurrent: boolean;
    readonly title?: string;
    readonly body?: string;
  },
  reauthToken: string,
) {
  return api.request<PolicyDraftRecord>({
    method: "POST",
    path: `/admin/policies/${type}/drafts`,
    body,
    reauthToken,
  });
}

export function updatePolicyDraft(
  api: ApiClient,
  type: PolicyType,
  body: { readonly title?: string; readonly body?: string },
  reauthToken: string,
) {
  return api.request<PolicyDraftRecord>({
    method: "PATCH",
    path: `/admin/policies/${type}/drafts`,
    body,
    reauthToken,
  });
}

export function discardPolicyDraft(
  api: ApiClient,
  type: PolicyType,
  reauthToken: string,
) {
  return api.request<{ readonly discarded: boolean }>({
    method: "DELETE",
    path: `/admin/policies/${type}/drafts`,
    reauthToken,
  });
}

export function publishPolicyDraft(
  api: ApiClient,
  type: PolicyType,
  reauthToken: string,
) {
  return api.request<PublishedPolicyRecord>({
    method: "POST",
    path: `/admin/policies/${type}/drafts/publish`,
    reauthToken,
  });
}
