import { Inject, Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession, type Filter } from 'mongodb';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import type { PolicyAcceptance, StudentAccount, StudentSession } from './student.types';

export type PurgeCursor = { purgeAfter: Date; id: ObjectId };

@Injectable()
export class StudentRepository {
  private readonly accounts;
  private readonly sessions;
  private readonly acceptances;

  constructor(@Inject(MONGO_DB) db: Db) {
    this.accounts = db.collection<StudentAccount>('student_accounts');
    this.sessions = db.collection<StudentSession>('student_sessions');
    this.acceptances = db.collection<PolicyAcceptance>('policy_acceptances');
  }

  findByFirebaseUid(firebaseUid: string, session?: ClientSession) {
    return this.accounts.findOne({ firebaseUid }, { session });
  }

  findByPhoneNumber(phoneNumber: string, session?: ClientSession) {
    return this.accounts.findOne({ phoneNumber }, { session });
  }

  findById(id: ObjectId, session?: ClientSession) {
    return this.accounts.findOne({ _id: id }, { session });
  }

  findSession(accountId: ObjectId, session?: ClientSession) {
    return this.sessions.findOne({ _id: accountId }, { session });
  }

  insertAccount(account: Omit<StudentAccount, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document: StudentAccount = { ...account, _id: account._id ?? new ObjectId() };
    return this.accounts.insertOne(document, { session }).then(() => document);
  }

  updateLastSignIn(id: ObjectId, now: Date, session?: ClientSession) {
    return this.accounts.updateOne({ _id: id }, { $set: { lastSignInAt: now, updatedAt: now } }, { session });
  }

  updateLastSeen(id: ObjectId, tokenHash: string, now: Date, session?: ClientSession) {
    return this.sessions.updateOne({ _id: id, tokenHash }, { $set: { lastSeenAt: now } }, { session });
  }

  deleteSession(id: ObjectId, tokenHash: string, session?: ClientSession) {
    return this.sessions.deleteOne({ _id: id, tokenHash }, { session });
  }

  updateProfile(
    id: ObjectId,
    update: Partial<Pick<StudentAccount, 'fullName' | 'email' | 'dateOfBirth' | 'gender'>>,
    now: Date,
    session?: ClientSession,
  ) {
    return this.accounts.updateOne({ _id: id }, { $set: { ...update, updatedAt: now } }, { session });
  }

  updatePhone(id: ObjectId, phoneNumber: string, now: Date, session?: ClientSession) {
    return this.accounts.updateOne({ _id: id }, { $set: { phoneNumber, updatedAt: now } }, { session });
  }

  async replaceSession(
    accountId: ObjectId,
    tokenHash: string,
    deviceId: string,
    deviceName: string | undefined,
    now: Date,
    session?: ClientSession,
  ) {
    return this.sessions.findOneAndUpdate(
      { _id: accountId },
      [
        {
          $set: {
            tokenHash,
            deviceId,
            ...(deviceName === undefined ? {} : { deviceName }),
            createdAt: now,
            lastSeenAt: now,
            generation: { $add: [{ $ifNull: ['$generation', 0] }, 1] },
          },
        },
      ],
      { upsert: true, returnDocument: 'after', session },
    );
  }

  insertAcceptances(
    acceptances: Array<Omit<PolicyAcceptance, '_id'> & { _id?: ObjectId }>,
    session?: ClientSession,
  ) {
    const documents = acceptances.map((acceptance) => ({
      ...acceptance,
      _id: acceptance._id ?? new ObjectId(),
    }));
    return this.acceptances.insertMany(documents, { session });
  }

  findAcceptance(accountId: ObjectId, type: string, session?: ClientSession) {
    return this.acceptances.findOne({ accountId, type }, { session });
  }

  list(filter: Filter<StudentAccount>, limit: number, cursor?: { createdAt: Date; id: ObjectId }) {
    const query: Filter<StudentAccount> = cursor
      ? {
          ...filter,
          $or: [
            { createdAt: { $lt: cursor.createdAt } },
            { createdAt: cursor.createdAt, _id: { $lt: cursor.id } },
          ],
        }
      : filter;
    return this.accounts
      .find(query)
      .sort({ createdAt: -1, _id: -1 })
      .limit(limit + 1)
      .toArray();
  }

  findAcceptances(accountId: ObjectId, session?: ClientSession) {
    return this.acceptances
      .find({ accountId }, { session, projection: { _id: 0, type: 1, version: 1, acceptedAt: 1, source: 1 } })
      .sort({ acceptedAt: 1 })
      .toArray();
  }

  updateStatus(
    id: ObjectId,
    fromStatus: StudentAccount['status'],
    update: Pick<StudentAccount, 'status' | 'statusReason' | 'statusChangedAt' | 'statusChangedBy'> & {
      subscriptionNote?: string;
    },
    session?: ClientSession,
  ) {
    return this.accounts.updateOne({ _id: id, status: fromStatus }, { $set: update }, { session });
  }

  deleteSessionForAccount(id: ObjectId, session?: ClientSession) {
    return this.sessions.deleteOne({ _id: id }, { session });
  }

  updateDeletion(id: ObjectId, now: Date, purgeAfter: Date, session?: ClientSession) {
    return this.accounts.updateOne(
      { _id: id, status: 'active' },
      { $set: { status: 'pending_deletion', deletionRequestedAt: now, purgeAfter, updatedAt: now } },
      { session },
    );
  }

  updateRecovery(id: ObjectId, now: Date, session?: ClientSession) {
    return this.accounts.updateOne(
      { _id: id, status: 'pending_deletion' },
      { $set: { status: 'active', updatedAt: now }, $unset: { deletionRequestedAt: '', purgeAfter: '' } },
      { session },
    );
  }

  async dueForPurge(now: Date, limit: number, after?: PurgeCursor, session?: ClientSession) {
    const dueFilter: Filter<StudentAccount> = {
      $or: [
        { status: 'pending_deletion', purgeAfter: { $lte: now } },
        { status: 'purged', firebaseDeletionPending: true },
      ],
    };
    const filter: Filter<StudentAccount> = after
      ? {
          $and: [
            dueFilter,
            {
              $or: [
                { purgeAfter: { $gt: after.purgeAfter } },
                { purgeAfter: after.purgeAfter, _id: { $gt: after.id } },
              ],
            },
          ],
        }
      : dueFilter;
    return this.accounts.find(filter, { session }).sort({ purgeAfter: 1, _id: 1 }).limit(limit).toArray();
  }

  markPurged(id: ObjectId, now: Date, session?: ClientSession) {
    return this.accounts.updateOne(
      { _id: id, status: 'pending_deletion', purgeAfter: { $lte: now } },
      {
        $set: { status: 'purged', purgedAt: now, firebaseDeletionPending: true, updatedAt: now },
        $unset: {
          phoneNumber: '',
          fullName: '',
          email: '',
          dateOfBirth: '',
          gender: '',
          deletionRequestedAt: '',
        },
      } as never,
      { session },
    );
  }

  findFirebaseDeletionPending(id: ObjectId, session?: ClientSession) {
    return this.accounts.findOne(
      { _id: id, status: 'purged', firebaseDeletionPending: true },
      { session, projection: { firebaseUid: 1, firebaseDeletionPending: 1 } },
    );
  }

  finishFirebaseDeletion(id: ObjectId, session?: ClientSession) {
    return this.accounts.updateOne(
      { _id: id, status: 'purged', firebaseDeletionPending: true },
      { $unset: { firebaseUid: '', firebaseDeletionPending: '' } },
      { session },
    );
  }
}
