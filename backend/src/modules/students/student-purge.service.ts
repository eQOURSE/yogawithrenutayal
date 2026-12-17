import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import { AuditService } from '../audit/audit.service';
import { FirebaseUserAdmin } from '../../platform/firebase/firebase-user-admin';
import { PersonalDataPurgerRegistry } from './personal-data-purger.registry';
import { StudentRepository } from './student.repository';

@Injectable()
export class StudentPurgeService {
  private readonly logger = new Logger(StudentPurgeService.name);

  constructor(
    private readonly repository: StudentRepository,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly purgers: PersonalDataPurgerRegistry,
    private readonly firebase: FirebaseUserAdmin,
  ) {}

  async purge(accountId: string): Promise<{ purged: boolean }> {
    if (!ObjectId.isValid(accountId))
      throw new AppError('NOT_FOUND', 'Student not found', HttpStatus.NOT_FOUND);
    const id = new ObjectId(accountId);
    const result = await this.transaction.run(async (session) => {
      const account = await this.repository.findById(id, session);
      if (!account) return { purged: false, firebaseUid: undefined };
      if (account.status === 'purged' && account.firebaseDeletionPending === false)
        return { purged: false, firebaseUid: undefined };
      if (account.status === 'purged' && account.firebaseDeletionPending)
        return { purged: true, firebaseUid: account.firebaseUid };
      const now = this.clock.now();
      if (account.status !== 'pending_deletion' || !account.purgeAfter || account.purgeAfter > now)
        return { purged: false, firebaseUid: undefined };
      for (const purger of this.purgers.all()) await purger.purge(accountId, session);
      await this.audit.record(
        {
          action: 'student.purge',
          actor: { type: 'system' },
          target: { type: 'student', id: accountId },
          metadata: { purgerCount: this.purgers.all().length },
        },
        session,
      );
      return { purged: true, firebaseUid: account.firebaseUid };
    });
    if (!result.firebaseUid) return { purged: result.purged };
    await this.firebase.deleteUser(result.firebaseUid);
    await this.transaction.run(async (session) => {
      const finished = await this.repository.finishFirebaseDeletion(id, session);
      if (finished.matchedCount !== 1 && finished.matchedCount !== 0)
        throw new Error('Firebase deletion state changed unexpectedly');
    });
    this.logger.log({ message: 'student purge completed', accountId });
    return { purged: result.purged };
  }
}
