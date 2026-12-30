import { HttpStatus, Injectable } from '@nestjs/common';
import { ObjectId, type Filter } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AppError } from '../../core/errors/app-error';
import { AuditService } from '../audit/audit.service';
import { ContentRepository } from '../content/content.repository';
import { StaffRepository } from '../staff/staff.repository';
import { StudentRepository } from './student.repository';
import type { StudentAccount, StudentStatus } from './student.types';

type Cursor = { createdAt: Date; id: ObjectId };
type Transition = 'suspend' | 'lift_suspension' | 'block' | 'unblock';
type AuditActor = { type: 'staff'; staffId: ObjectId } | { type: 'cli' };

const REQUIRED_POLICY_TYPES = ['terms', 'privacy', 'refund', 'health_disclaimer'] as const;
const DEV_STUDENT_PRESETS = [
  { index: 1, status: 'active' as const },
  { index: 2, status: 'active' as const },
  { index: 3, status: 'suspended' as const },
  { index: 4, status: 'pending_deletion' as const },
];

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
    private readonly content: ContentRepository,
  ) {}

  async seedDevStudents() {
    return this.transaction.run(async (session) => {
      const owner = await this.staff.findBootstrappedOwner(session);
      if (!owner)
        throw new AppError(
          'DEV_STUDENT_OWNER_REQUIRED',
          'Bootstrap the staff owner before seeding students',
          HttpStatus.CONFLICT,
        );
      const policies = await Promise.all(
        REQUIRED_POLICY_TYPES.map((type) => this.content.findCurrentPolicy(type, session)),
      );
      if (policies.some((policy) => !policy))
        throw new AppError('POLICIES_UNAVAILABLE', 'Required policies are unavailable', 503);
      const now = this.clock.now();
      const counts = { created: 0, active: 0, suspended: 0, pendingDeletion: 0 };
      for (const preset of DEV_STUDENT_PRESETS) {
        const firebaseUid = `dev-student-${preset.index}`;
        if (await this.repository.findByFirebaseUid(firebaseUid, session)) continue;
        const account = await this.repository.insertAccount(
          {
            firebaseUid,
            phoneNumber: `+91000000000${preset.index}`,
            fullName: `Dev Student ${preset.index}`,
            email: `dev-student-${preset.index}@example.test`,
            dateOfBirth: '1990-01-01',
            gender: 'other',
            status: 'active',
            createdAt: now,
            updatedAt: now,
          },
          session,
        );
        await this.repository.insertAcceptances(
          REQUIRED_POLICY_TYPES.map((type, index) => ({
            accountId: account._id,
            type,
            version: policies[index]!.version,
            acceptedAt: now,
            source: 'registration' as const,
          })),
          session,
        );
        if (preset.status === 'suspended') {
          await this.applyStatus(
            'suspend',
            account._id,
            owner._id,
            'DEV PLACEHOLDER',
            undefined,
            { type: 'cli' },
            session,
          );
          counts.suspended += 1;
        } else if (preset.status === 'pending_deletion') {
          const updated = await this.repository.updateDeletion(
            account._id,
            now,
            new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000),
            session,
          );
          if (updated.matchedCount !== 1) throw new AppError('INVALID_STATE', 'Student seed changed', 409);
          counts.pendingDeletion += 1;
        } else counts.active += 1;
        counts.created += 1;
      }
      return counts;
    });
  }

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
    const staffObjectId = this.parseId(staffId);
    return this.transaction.run((session) =>
      this.applyStatus(
        action,
        id,
        staffObjectId,
        reason,
        subscriptionNote,
        { type: 'staff', staffId: staffObjectId },
        session,
      ),
    );
  }

  private async applyStatus(
    action: Transition,
    id: ObjectId,
    staffObjectId: ObjectId,
    reason: string,
    subscriptionNote: string | undefined,
    actor: AuditActor,
    session: Parameters<Parameters<TransactionRunner['run']>[0]>[0],
  ) {
    const auditReason = subscriptionNote ? `${reason} | subscription: ${subscriptionNote}` : reason;
    if (auditReason.length > 500) throw badRequest('Reason is too long');
    const auditAction = (
      {
        suspend: 'student.suspend',
        lift_suspension: 'student.lift_suspension',
        block: 'student.block',
        unblock: 'student.unblock',
      } as const
    )[action];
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
      action === 'unblock' ? { deletedCount: 0 } : await this.repository.deleteSessionForAccount(id, session);
    const sessionRevoked = deleted.deletedCount === 1;
    // TODO(Task 28): subscription adjustments are separate (FR-047)
    await this.audit.record(
      {
        action: auditAction,
        actor,
        target: { type: 'student', id: id.toHexString() },
        reason: auditReason,
        metadata: { fromStatus, toStatus, sessionRevoked },
      },
      session,
    );
    return this.detailItem({ ...account, ...update });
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
