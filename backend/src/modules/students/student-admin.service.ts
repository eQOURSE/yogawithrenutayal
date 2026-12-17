import { HttpStatus, Injectable } from '@nestjs/common';
import { ObjectId, type Filter } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import { AuditService } from '../audit/audit.service';
import { StaffRepository } from '../staff/staff.repository';
import { StudentRepository } from './student.repository';
import type { StudentAccount, StudentStatus } from './student.types';

type Cursor = { createdAt: Date; id: ObjectId };
type Transition = 'suspend' | 'lift_suspension' | 'block' | 'unblock';

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function badRequest(message: string) {
  return new AppError('VALIDATION_FAILED', message, HttpStatus.BAD_REQUEST);
}

@Injectable()
export class StudentAdminService {
  constructor(
    private readonly repository: StudentRepository,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly audit: AuditService,
    private readonly staff: StaffRepository,
  ) {}

  async list(query: { status?: StudentStatus; phone?: string; q?: string; limit: number; cursor?: string }) {
    const cursor = this.decodeCursor(query.cursor);
    const filter: Filter<StudentAccount> = {};
    if (query.status) filter.status = query.status;
    if (query.phone) filter.phoneNumber = query.phone;
    if (query.q) filter.fullName = { $regex: `^${escapeRegex(query.q)}`, $options: 'i' };
    const rows = await this.repository.list(filter, query.limit, cursor);
    const hasMore = rows.length > query.limit;
    const items = rows.slice(0, query.limit).map((account) => this.listItem(account));
    return {
      items,
      ...(hasMore && items.length ? { nextCursor: this.encodeCursor(rows[items.length - 1]!) } : {}),
    };
  }

  async detail(idValue: string, includeAcceptances: boolean) {
    const id = this.parseId(idValue);
    const account = await this.repository.findById(id);
    if (!account) throw new AppError('NOT_FOUND', 'Student not found', HttpStatus.NOT_FOUND);
    const result = this.detailItem(account);
    if (includeAcceptances && result.status !== 'purged') {
      result.acceptances = (await this.repository.findAcceptances(id)).map((acceptance) => ({
        type: acceptance.type,
        version: acceptance.version,
        acceptedAt: acceptance.acceptedAt.toISOString(),
        source: acceptance.source,
      }));
    }
    return result;
  }

  suspend(idValue: string, staffId: string, reason: string, subscriptionNote?: string) {
    return this.changeStatus('suspend', idValue, staffId, reason, subscriptionNote);
  }

  liftSuspension(idValue: string, staffId: string, reason: string) {
    return this.changeStatus('lift_suspension', idValue, staffId, reason);
  }

  block(idValue: string, staffId: string, reason: string) {
    return this.changeStatus('block', idValue, staffId, reason);
  }

  unblock(idValue: string, staffId: string, reason: string) {
    return this.changeStatus('unblock', idValue, staffId, reason);
  }

  private async changeStatus(
    action: Transition,
    idValue: string,
    staffId: string,
    rawReason: string,
    rawSubscriptionNote?: string,
  ) {
    const id = this.parseId(idValue);
    const reason = this.cleanReason(rawReason);
    const subscriptionNote =
      rawSubscriptionNote === undefined ? undefined : this.cleanOptionalNote(rawSubscriptionNote);
    const auditReason = subscriptionNote ? `${reason} | subscription: ${subscriptionNote}` : reason;
    if (auditReason.length > 500) throw badRequest('Reason is too long');
    const staffObjectId = this.parseId(staffId);
    const auditAction = (
      {
        suspend: 'student.suspend',
        lift_suspension: 'student.lift_suspension',
        block: 'student.block',
        unblock: 'student.unblock',
      } as const
    )[action];
    return this.transaction.run(async (session) => {
      if (action === 'unblock') {
        const staff = await this.staff.findById(staffObjectId, session);
        if (!staff?.isSuperAdmin)
          throw new AppError('PERMISSION_DENIED', 'Permission denied', HttpStatus.FORBIDDEN);
      }
      const account = await this.repository.findById(id, session);
      if (!account) throw new AppError('NOT_FOUND', 'Student not found', HttpStatus.NOT_FOUND);
      const fromStatus = account.status;
      const allowed =
        (action === 'suspend' && fromStatus === 'active') ||
        (action === 'lift_suspension' && fromStatus === 'suspended') ||
        (action === 'block' && (fromStatus === 'active' || fromStatus === 'suspended')) ||
        (action === 'unblock' && fromStatus === 'blocked');
      if (!allowed)
        throw new AppError('INVALID_STATE', 'Student state transition is invalid', HttpStatus.CONFLICT);
      const toStatus = action === 'suspend' ? 'suspended' : action === 'block' ? 'blocked' : 'active';
      const now = this.clock.now();
      const update = {
        status: toStatus,
        statusReason: reason,
        statusChangedAt: now,
        statusChangedBy: staffObjectId,
        ...(action === 'suspend' && subscriptionNote !== undefined ? { subscriptionNote } : {}),
      } as Pick<StudentAccount, 'status' | 'statusReason' | 'statusChangedAt' | 'statusChangedBy'> & {
        subscriptionNote?: string;
      };
      const updated = await this.repository.updateStatus(id, fromStatus, update, session);
      if (updated.matchedCount !== 1)
        throw new AppError('INVALID_STATE', 'Student state transition is invalid', HttpStatus.CONFLICT);
      const deleted =
        action === 'unblock'
          ? { deletedCount: 0 }
          : await this.repository.deleteSessionForAccount(id, session);
      const sessionRevoked = deleted.deletedCount === 1;
      // TODO(Task 28): subscription adjustments are separate (FR-047)
      await this.audit.record(
        {
          action: auditAction,
          actor: { type: 'staff', staffId: staffObjectId },
          target: { type: 'student', id: id.toHexString() },
          reason: auditReason,
          metadata: { fromStatus, toStatus, sessionRevoked },
        },
        session,
      );
      return this.detailItem({ ...account, ...update });
    });
  }

  private cleanReason(value: string) {
    const cleaned = value.replace(/\p{Cc}/gu, '').trim();
    if (cleaned.length < 5 || cleaned.length > 500) throw badRequest('Reason is invalid');
    return cleaned;
  }

  private cleanOptionalNote(value: string) {
    const cleaned = value.replace(/\p{Cc}/gu, '').trim();
    if (cleaned.length > 500) throw badRequest('Subscription note is invalid');
    return cleaned;
  }

  private parseId(value: string) {
    if (!/^[0-9a-fA-F]{24}$/.test(value))
      throw new AppError('NOT_FOUND', 'Student not found', HttpStatus.NOT_FOUND);
    return new ObjectId(value);
  }

  private encodeCursor(account: StudentAccount) {
    return Buffer.from(
      JSON.stringify({ createdAt: account.createdAt.toISOString(), id: account._id }),
      'utf8',
    ).toString('base64url');
  }

  private decodeCursor(value?: string): Cursor | undefined {
    if (!value) return undefined;
    try {
      const parsed = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as {
        createdAt?: string;
        id?: string;
      };
      if (!parsed.createdAt || !parsed.id || !ObjectId.isValid(parsed.id)) throw new Error('invalid cursor');
      const createdAt = new Date(parsed.createdAt);
      if (Number.isNaN(createdAt.getTime())) throw new Error('invalid cursor');
      return { createdAt, id: new ObjectId(parsed.id) };
    } catch {
      throw badRequest('Invalid cursor');
    }
  }

  private listItem(account: StudentAccount) {
    return {
      id: account._id.toHexString(),
      fullName: account.fullName,
      phoneNumber: account.phoneNumber,
      status: account.status,
      createdAt: account.createdAt.toISOString(),
      ...(account.lastSignInAt ? { lastSignInAt: account.lastSignInAt.toISOString() } : {}),
    };
  }

  private detailItem(account: StudentAccount) {
    if (account.status === 'purged') {
      return {
        id: account._id.toHexString(),
        status: 'purged' as const,
        purgedAt: account.purgedAt?.toISOString() ?? account.updatedAt.toISOString(),
        createdAt: account.createdAt.toISOString(),
      };
    }
    return {
      id: account._id.toHexString(),
      phoneNumber: account.phoneNumber,
      fullName: account.fullName,
      email: account.email,
      dateOfBirth: account.dateOfBirth,
      gender: account.gender,
      status: account.status,
      createdAt: account.createdAt.toISOString(),
      ...(account.statusReason ? { statusReason: account.statusReason } : {}),
      ...(account.statusChangedAt ? { statusChangedAt: account.statusChangedAt.toISOString() } : {}),
      ...(account.statusChangedBy ? { statusChangedBy: account.statusChangedBy.toHexString() } : {}),
      ...(account.subscriptionNote ? { subscriptionNote: account.subscriptionNote } : {}),
    } as {
      id: string;
      phoneNumber: string;
      fullName: string;
      email: string;
      dateOfBirth: string;
      gender: StudentAccount['gender'];
      status: StudentStatus;
      createdAt: string;
      statusReason?: string;
      statusChangedAt?: string;
      statusChangedBy?: string;
      subscriptionNote?: string;
      acceptances?: Array<{ type: string; version: number; acceptedAt: string; source: string }>;
    };
  }
}
