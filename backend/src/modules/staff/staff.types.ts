import type { ObjectId } from 'mongodb';

export type StaffStatus = 'active' | 'disabled';

export interface StaffAccount {
  _id: ObjectId;
  firebaseUid: string;
  phoneNumber: string;
  email?: string;
  displayName: string;
  status: StaffStatus;
  isSuperAdmin: boolean;
  isOwner: boolean;
  roleIds: ObjectId[];
  createdAt: Date;
  updatedAt: Date;
  lastSignInAt?: Date;
}

export interface StaffSession {
  _id: string;
  staffId: ObjectId;
  createdAt: Date;
  lastSeenAt: Date;
  idleExpiresAt: Date;
  absoluteExpiresAt: Date;
  revokedAt?: Date;
}

export interface StaffPrincipal {
  staffId: string;
  sessionId: string;
  isSuperAdmin: boolean;
  isOwner: boolean;
}

export const STAFF_SESSION_COOKIE = '__Host-staff_sid';
export const STAFF_IDLE_MS = 7 * 24 * 60 * 60 * 1000;
export const STAFF_ABSOLUTE_MS = 30 * 24 * 60 * 60 * 1000;
export const STAFF_SLIDE_THROTTLE_MS = 5 * 60 * 1000;
