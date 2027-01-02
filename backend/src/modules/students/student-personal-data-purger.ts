import { Injectable } from '@nestjs/common';
import { ObjectId, type ClientSession } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { StudentRepository } from './student.repository';
import type { PersonalDataPurger } from './personal-data-purger';

@Injectable()
export class StudentPersonalDataPurger implements PersonalDataPurger {
  readonly name = 'students';

  constructor(
    private readonly repository: StudentRepository,
    private readonly clock: Clock,
  ) {}

  async purge(accountId: string, session: ClientSession): Promise<void> {
    const id = new ObjectId(accountId);
    const account = await this.repository.findById(id, session);
    if (!account || account.status !== 'pending_deletion') return;
    const updated = await this.repository.markPurged(id, this.clock.now(), session);
    if (updated.matchedCount !== 1) throw new Error('Student changed during purge');
    const deleted = await this.repository.deleteSessionForAccount(id, session);
    if (deleted.deletedCount > 1) throw new Error('Multiple student sessions found during purge');
  }
}
