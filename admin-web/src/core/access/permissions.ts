export const PERMISSION_KEYS = [
  "staff.manage",
  "roles.manage",
  "audit.read",
  "content.manage",
  "students.read",
  "students.suspend",
  "students.subscriptions.adjust",
  "media.manage",
  "premieres.schedule",
  "free-videos.manage",
  "refunds.decide",
  "payments.read",
  "notifications.send",
  "system.manage",
  "chat.instructor",
  "chat.support",
  "reports.read",
  "reports.export",
] as const;

export type PermissionKey = (typeof PERMISSION_KEYS)[number];

const PERMISSION_SET: ReadonlySet<string> = new Set(PERMISSION_KEYS);

export function isPermissionKey(value: string): value is PermissionKey {
  return PERMISSION_SET.has(value);
}

export function filterKnownPermissions(
  values: readonly string[],
): readonly PermissionKey[] {
  return values.filter(isPermissionKey);
}
