import type { ObjectId } from 'mongodb';
import type { PermissionKey } from './permissions';

export type RoleStatus = 'active' | 'archived';

export interface Role {
  _id: ObjectId;
  name: string;
  nameKey: string;
  description: string;
  permissions: PermissionKey[];
  status: RoleStatus;
  createdAt: Date;
  updatedAt: Date;
}
