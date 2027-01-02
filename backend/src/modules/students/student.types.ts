import type { ObjectId } from 'mongodb';

export type StudentStatus = 'active' | 'suspended' | 'blocked' | 'pending_deletion' | 'purged';
export type StudentGender = 'female' | 'male' | 'other';

export interface StudentAccount {
  _id: ObjectId;
  firebaseUid: string;
  phoneNumber: string;
  fullName: string;
  email: string;
  dateOfBirth: string;
  gender: StudentGender;
  status: StudentStatus;
  createdAt: Date;
  updatedAt: Date;
  lastSignInAt?: Date;
  statusReason?: string;
  statusChangedAt?: Date;
  statusChangedBy?: ObjectId;
  subscriptionNote?: string;
  deletionRequestedAt?: Date;
  purgeAfter?: Date;
  purgedAt?: Date;
  firebaseDeletionPending?: boolean;
}

export interface StudentSession {
  _id: ObjectId;
  tokenHash: string;
  generation: number;
  deviceId: string;
  deviceName?: string;
  createdAt: Date;
  lastSeenAt: Date;
}

export interface StudentPrincipal {
  accountId: string;
  sessionGeneration: number;
  firebaseUid: string;
}

export interface PolicyAcceptance {
  _id: ObjectId;
  accountId: ObjectId;
  type: string;
  version: number;
  acceptedAt: Date;
  source: 'registration' | 'profile_update';
}
