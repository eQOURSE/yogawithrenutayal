import { Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession } from 'mongodb';
import { Inject } from '@nestjs/common';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import type { StaffAccount, StaffSession } from './staff.types';

@Injectable()
export class StaffRepository {
  private readonly accounts;
  private readonly sessions;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.accounts = db.collection<StaffAccount>('staff_accounts');
    this.sessions = db.collection<StaffSession>('staff_sessions');
  }

  findByFirebaseUid(firebaseUid: string, session?: ClientSession) {
    return this.accounts.findOne({ firebaseUid }, { session });
  }

  findById(id: ObjectId, session?: ClientSession) {
    return this.accounts.findOne({ _id: id }, { session });
  }

  countSuperAdmins(session?: ClientSession) {
    return this.accounts.countDocuments({ isSuperAdmin: true }, { session });
  }

  findByPhoneNumber(phoneNumber: string, session?: ClientSession) {
    return this.accounts.findOne({ phoneNumber }, { session });
  }

  findByEmail(email: string, session?: ClientSession) {
    return this.accounts.findOne({ email }, { session });
  }

  findBootstrappedOwner(session?: ClientSession) {
    return this.accounts.findOne<Pick<StaffAccount, '_id'>>(
      { isOwner: true, isSuperAdmin: true },
      { session, projection: { _id: 1 } },
    );
  }

  async list(skip = 0, limit = 50, session?: ClientSession) {
    return this.accounts.find({}, { session }).sort({ _id: 1 }).skip(skip).limit(limit).toArray();
  }

  updateAccount(
    id: ObjectId,
    update: Partial<Pick<StaffAccount, 'displayName' | 'roleIds' | 'status' | 'updatedAt'>>,
    session?: ClientSession,
  ) {
    return this.accounts.updateOne({ _id: id }, { $set: update }, { session });
  }

  async insertAccount(account: Omit<StaffAccount, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document: StaffAccount = { ...account, _id: account._id ?? new ObjectId() };
    await this.accounts.insertOne(document, { session });
    return document;
  }

  updateLastSignIn(id: ObjectId, now: Date, session?: ClientSession) {
    return this.accounts.updateOne({ _id: id }, { $set: { lastSignInAt: now, updatedAt: now } }, { session });
  }

  insertSession(session: StaffSession, mongoSession?: ClientSession) {
    return this.sessions.insertOne(session, { session: mongoSession });
  }

  findSession(id: string, mongoSession?: ClientSession) {
    return this.sessions.findOne({ _id: id }, { session: mongoSession });
  }

  updateSession(
    id: string,
    update: Partial<Pick<StaffSession, 'lastSeenAt' | 'idleExpiresAt' | 'revokedAt'>>,
    mongoSession?: ClientSession,
  ) {
    return this.sessions.updateOne({ _id: id }, { $set: update }, { session: mongoSession });
  }

  revokeSessions(staffId: ObjectId, now: Date, session?: ClientSession) {
    return this.sessions.updateMany(
      { staffId, revokedAt: { $exists: false } },
      { $set: { revokedAt: now } },
      { session },
    );
  }

  async sessionCount() {
    return this.sessions.countDocuments();
  }
}
