export const AUDIT_ACTIONS = [
  'staff.bootstrap',
  'staff.sign_in',
  'staff.sign_out',
  'role.create',
  'role.update',
  'role.archive',
  'role.restore',
  'staff.invite',
  'staff.update',
  'staff.disable',
  'staff.enable',
] as const;
export type AuditAction = (typeof AUDIT_ACTIONS)[number];
