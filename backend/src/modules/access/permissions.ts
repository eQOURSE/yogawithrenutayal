export const PERMISSION_CATALOGUE = {
  'staff.manage': { group: 'Staff', description: 'Invite, edit, disable or enable staff and assign roles.' },
  'roles.manage': { group: 'Roles', description: 'Create, edit or archive roles and read the catalogue.' },
  'audit.read': { group: 'Audit', description: 'Read audit events.' },
  'content.manage': { group: 'Content', description: 'Manage FAQs and policies.' },
  'students.read': { group: 'Students', description: 'Read student accounts.' },
  'students.suspend': { group: 'Students', description: 'Suspend or block students.' },
  'students.subscriptions.adjust': {
    group: 'Students',
    description: 'Adjust student subscriptions; billing adjustments are owner-only.',
  },
  'media.manage': { group: 'Media', description: 'Manage media.' },
  'premieres.schedule': { group: 'Media', description: 'Schedule premieres.' },
  'free-videos.manage': { group: 'Media', description: 'Manage free videos.' },
  'refunds.decide': { group: 'Payments', description: 'Decide refunds.' },
  'payments.read': { group: 'Payments', description: 'Read payment records.' },
  'notifications.send': { group: 'Notifications', description: 'Send notifications.' },
  'system.manage': { group: 'System', description: 'Manage system settings.' },
  'chat.instructor': { group: 'Chat', description: 'Use instructor chat.' },
  'chat.support': { group: 'Chat', description: 'Use support chat.' },
  'reports.read': { group: 'Reports', description: 'Read reports.' },
  'reports.export': { group: 'Reports', description: 'Export reports.' },
} as const;

export const PERMISSION_KEYS = Object.keys(PERMISSION_CATALOGUE) as Array<keyof typeof PERMISSION_CATALOGUE>;
export type PermissionKey = (typeof PERMISSION_KEYS)[number];

export function isPermissionKey(value: string): value is PermissionKey {
  return Object.prototype.hasOwnProperty.call(PERMISSION_CATALOGUE, value);
}
