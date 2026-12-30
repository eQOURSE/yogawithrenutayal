/**
 * Available admin modules.
 * Gated modules stay available: false until their backend dependency is merged
 * into develop and published in docs/api/openapi.json.
 */

import type { PermissionKey } from "@/core/access/permissions";

export type ModuleRequirement =
  { readonly permission: PermissionKey } | { readonly owner: true };

export type ModuleGroup =
  | "Account Admin"
  | "Content"
  | "Students"
  | "Media & Premieres"
  | "Billing"
  | "Operations"
  | "Engagement";

export interface ModuleRegistryEntry {
  readonly id: string;
  readonly key: string;
  readonly label: string;
  readonly description: string;
  readonly group: ModuleGroup;
  readonly path: `/${string}`;
  readonly route: `/${string}`;
  readonly requires: ModuleRequirement;
  readonly available: boolean;
  readonly phase: 1 | 2 | 3 | 4 | 5;
  readonly frIds: readonly string[];
}

export const MODULES: readonly ModuleRegistryEntry[] = [
  // Phase 1 — Buildable now (Account Admin & Content)
  {
    id: "roles",
    key: "roles",
    label: "Roles & Permissions",
    description: "Define staff roles and grouped module permissions.",
    group: "Account Admin",
    path: "/roles",
    route: "/roles",
    requires: { permission: "roles.manage" },
    available: true,
    phase: 1,
    frIds: ["FR-109"],
  },
  {
    id: "staff",
    key: "staff",
    label: "Staff Directory",
    description:
      "Invite team members, manage roles, and enable or disable access.",
    group: "Account Admin",
    path: "/staff",
    route: "/staff",
    requires: { permission: "staff.manage" },
    available: true,
    phase: 1,
    frIds: ["FR-110", "FR-111", "FR-114"],
  },
  {
    id: "audit",
    key: "audit",
    label: "Audit Log",
    description: "Inspect immutable IST-filtered records of admin actions.",
    group: "Account Admin",
    path: "/audit",
    route: "/audit",
    requires: { permission: "audit.read" },
    available: true,
    phase: 1,
    frIds: ["FR-115", "FR-116", "FR-117", "FR-118"],
  },
  {
    id: "faq-categories",
    key: "faq-categories",
    label: "FAQ Categories",
    description: "Organize student help categories and display order.",
    group: "Content",
    path: "/content/faq-categories",
    route: "/content/faq-categories",
    requires: { permission: "content.manage" },
    available: true,
    phase: 1,
    frIds: ["FR-128", "FR-129"],
  },
  {
    id: "faqs",
    key: "faqs",
    label: "FAQs",
    description:
      "Author, preview safe Markdown, publish, unpublish, or archive FAQs.",
    group: "Content",
    path: "/content/faqs",
    route: "/content/faqs",
    requires: { permission: "content.manage" },
    available: true,
    phase: 1,
    frIds: ["FR-128", "FR-129"],
  },
  {
    id: "policies",
    key: "policies",
    label: "Legal & Platform Policies",
    description:
      "Maintain the 5 policy types, drafts, and immutable published versions.",
    group: "Content",
    path: "/content/policies",
    route: "/content/policies",
    requires: { permission: "content.manage" },
    available: true,
    phase: 1,
    frIds: ["FR-130", "FR-131"],
  },

  // Gated modules — stay available: false with no route/page/mock until OpenAPI gate opens
  {
    id: "students",
    key: "students",
    label: "Students",
    description: "Search students, and suspend, block or unblock accounts.",
    group: "Students",
    path: "/students",
    route: "/students",
    requires: { permission: "students.read" },
    available: true,
    phase: 1,
    frIds: ["FR-112", "FR-113", "FR-007", "FR-011"],
  },
  {
    id: "media-videos",
    key: "media-videos",
    label: "Video Library",
    description:
      "Video details, categories and difficulty. Upload arrives in a later release.",
    group: "Media & Premieres",
    path: "/media/videos",
    route: "/media/videos",
    requires: { permission: "media.manage" },
    available: true,
    phase: 2,
    frIds: ["FR-093", "FR-094", "FR-098", "FR-105", "FR-106"],
  },
  {
    id: "video-categories",
    key: "video-categories",
    label: "Video Categories",
    description: "Manage reusable video categories and display order.",
    group: "Media & Premieres",
    path: "/media/categories",
    route: "/media/categories",
    requires: { permission: "media.manage" },
    available: true,
    phase: 2,
    frIds: ["FR-095"],
  },
  {
    id: "difficulty-levels",
    key: "difficulty-levels",
    label: "Difficulty Levels",
    description: "Manage reusable video difficulty levels and display order.",
    group: "Media & Premieres",
    path: "/media/difficulty-levels",
    route: "/media/difficulty-levels",
    requires: { permission: "media.manage" },
    available: true,
    phase: 2,
    frIds: ["FR-095"],
  },
  {
    id: "premieres",
    key: "premieres",
    label: "Premiere Calendar",
    description:
      "Schedule IST daily premieres (waits for backend Tasks 18–25).",
    group: "Media & Premieres",
    path: "/premieres",
    route: "/premieres",
    requires: { permission: "premieres.schedule" },
    available: false,
    phase: 2,
    frIds: ["FR-013", "FR-022", "FR-096", "FR-097", "FR-098"],
  },
  {
    id: "free-videos",
    key: "free-videos",
    label: "Free Videos",
    description:
      "Publish and unpublish complimentary videos (waits for backend Tasks 18–25).",
    group: "Media & Premieres",
    path: "/free-videos",
    route: "/free-videos",
    requires: { permission: "free-videos.manage" },
    available: false,
    phase: 2,
    frIds: ["FR-026", "FR-033", "FR-099"],
  },
  {
    id: "billing-plans",
    key: "billing-plans",
    label: "Subscription Plans",
    description:
      "Owner plan and INR pricing management (waits for backend Tasks 26–33).",
    group: "Billing",
    path: "/billing/plans",
    route: "/billing/plans",
    requires: { owner: true },
    available: false,
    phase: 3,
    frIds: ["FR-034", "FR-039", "FR-040"],
  },
  {
    id: "billing-promos",
    key: "billing-promos",
    label: "Promo Codes",
    description:
      "Owner promo campaigns and usage figures (waits for backend Tasks 26–33).",
    group: "Billing",
    path: "/billing/promos",
    route: "/billing/promos",
    requires: { owner: true },
    available: false,
    phase: 3,
    frIds: ["FR-048", "FR-052"],
  },
  {
    id: "billing-payments",
    key: "billing-payments",
    label: "Payments Ledger",
    description:
      "Verified Paytm transactions and GST invoices (waits for backend Tasks 26–33).",
    group: "Billing",
    path: "/billing/payments",
    route: "/billing/payments",
    requires: { permission: "payments.read" },
    available: false,
    phase: 3,
    frIds: ["FR-041", "FR-045"],
  },
  {
    id: "billing-refunds",
    key: "billing-refunds",
    label: "Refund Requests",
    description:
      "Review and decide student refund requests (waits for backend Tasks 26–33).",
    group: "Billing",
    path: "/billing/refunds",
    route: "/billing/refunds",
    requires: { permission: "refunds.decide" },
    available: false,
    phase: 3,
    frIds: ["FR-053", "FR-060"],
  },
  {
    id: "announcements",
    key: "announcements",
    label: "Announcements",
    description:
      "Send or schedule IST announcements (waits for backend Tasks 34–40).",
    group: "Operations",
    path: "/notifications/announcements",
    route: "/notifications/announcements",
    requires: { permission: "notifications.send" },
    available: false,
    phase: 4,
    frIds: ["FR-088", "FR-089"],
  },
  {
    id: "system",
    key: "system",
    label: "System Controls",
    description:
      "App updates, maintenance mode, and downtime logs (waits for backend Tasks 34–40).",
    group: "Operations",
    path: "/system",
    route: "/system",
    requires: { permission: "system.manage" },
    available: false,
    phase: 4,
    frIds: ["FR-132", "FR-136"],
  },
  {
    id: "chat-instructor",
    key: "chat-instructor",
    label: "Instructor Chat",
    description: "Student-instructor inbox (waits for backend Tasks 41–45).",
    group: "Engagement",
    path: "/chat/instructor",
    route: "/chat/instructor",
    requires: { permission: "chat.instructor" },
    available: false,
    phase: 5,
    frIds: ["FR-071", "FR-084"],
  },
  {
    id: "chat-support",
    key: "chat-support",
    label: "Support Chat",
    description: "Student support inbox (waits for backend Tasks 41–45).",
    group: "Engagement",
    path: "/chat/support",
    route: "/chat/support",
    requires: { permission: "chat.support" },
    available: false,
    phase: 5,
    frIds: ["FR-071", "FR-084"],
  },
  {
    id: "reports",
    key: "reports",
    label: "Reports & Exports",
    description:
      "Metrics dashboard and exports (waits for backend Tasks 41–45).",
    group: "Engagement",
    path: "/reports",
    route: "/reports",
    requires: { permission: "reports.read" },
    available: false,
    phase: 5,
    frIds: ["FR-119", "FR-127"],
  },
] as const;

export type AdminModule = ModuleRegistryEntry;
