import { Inject, Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession } from 'mongodb';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import type { Role, RoleStatus } from './roles.types';

@Injectable()
export class RolesRepository {
  private readonly roles;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.roles = db.collection<Role>('roles');
  }

  findById(id: ObjectId, session?: ClientSession) {
    return this.roles.findOne({ _id: id }, { session });
  }

  findByNameKey(nameKey: string, session?: ClientSession) {
    return this.roles.findOne({ nameKey }, { session });
  }

  async findByIds(ids: ObjectId[], session?: ClientSession) {
    return this.roles.find({ _id: { $in: ids } }, { session }).toArray();
  }

  async list(status?: RoleStatus, session?: ClientSession) {
    return this.roles
      .find(status ? { status } : {}, { session })
      .sort({ status: 1, nameKey: 1 })
      .toArray();
  }

  async insert(role: Omit<Role, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document: Role = { ...role, _id: role._id ?? new ObjectId() };
    await this.roles.insertOne(document, { session });
    return document;
  }

  update(
    id: ObjectId,
    update: Partial<Pick<Role, 'name' | 'nameKey' | 'description' | 'permissions' | 'status' | 'updatedAt'>>,
    session?: ClientSession,
  ) {
    return this.roles.updateOne({ _id: id }, { $set: update }, { session });
  }
}
/* istanbul ignore file -- Mongo adapter plumbing is covered by repository/integration tests. */
