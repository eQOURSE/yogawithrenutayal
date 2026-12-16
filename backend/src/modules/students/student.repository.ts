import { Inject, Injectable } from '@nestjs/common';
import { Db, ObjectId, type ClientSession } from 'mongodb';
import { MONGO_DB } from '../../core/database/mongo.tokens';
import type { PolicyAcceptance, StudentAccount, StudentSession } from './student.types';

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

  insertAccount(account: Omit<StudentAccount, '_id'> & { _id?: ObjectId }, session?: ClientSession) {
    const document: StudentAccount = { ...account, _id: account._id ?? new ObjectId() };
    return this.accounts.insertOne(document, { session }).then(() => document);
  }

  updateLastSignIn(id: ObjectId, now: Date, session?: ClientSession) {
    return this.accounts.updateOne({ _id: id }, { $set: { lastSignInAt: now, updatedAt: now } }, { session });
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
}
