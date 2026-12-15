import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { MongoServerError, ObjectId } from 'mongodb';
import { Clock } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { FirebaseUserAdmin } from '../../platform/firebase/firebase-user-admin';
import { AccessService } from '../access/access.service';
import { RolesRepository } from '../access/roles.repository';
import { StaffRepository } from './staff.repository';
import type { StaffPrincipal } from './staff.types';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class StaffManagementService {
  constructor(
    private readonly repository: StaffRepository,
    private readonly roles: RolesRepository,
    private readonly firebase: FirebaseUserAdmin,
    private readonly transaction: TransactionRunner,
    private readonly clock: Clock,
    private readonly access: AccessService,
    @Optional() private readonly audit?: AuditService,
  ) {}

  async list() {
    const accounts = await this.repository.list();
    return {
      items: accounts.map((account) => ({
        id: account._id.toHexString(),
        displayName: account.displayName,
        status: account.status,
        isSuperAdmin: account.isSuperAdmin,
        isOwner: account.isOwner,
        roleIds: account.roleIds.map((id) => id.toHexString()),
        lastSignInAt: account.lastSignInAt?.toISOString(),
      })),
      nextCursor: undefined,
    };
  }

  async detail(idValue: string) {
    const account = await this.find(idValue);
    return this.present(account);
  }

  async invite(
    input: { displayName: string; phoneNumber: string; email: string; roleIds: string[] },
    principal?: StaffPrincipal,
  ) {
    const roles = await this.activeRoles(input.roleIds);
    const email = input.email.toLowerCase();
    if (
      (await this.repository.findByPhoneNumber(input.phoneNumber)) ||
      (await this.repository.findByEmail(email))
    )
      throw new AppError('STAFF_ALREADY_EXISTS', 'Staff member already exists', HttpStatus.CONFLICT);
    const emailUser = await this.firebase.getUserByEmail(email);
    const phoneUser = await this.firebase.getUserByPhoneNumber(input.phoneNumber);
    if (emailUser && phoneUser && emailUser.uid !== phoneUser.uid)
      throw new AppError('STAFF_ALREADY_EXISTS', 'Staff member already exists', HttpStatus.CONFLICT);
    const user =
      emailUser ??
      phoneUser ??
      (await this.firebase.createUser({
        email,
        phoneNumber: input.phoneNumber,
        displayName: input.displayName,
        emailVerified: false,
      }));
    if (user.email !== email || user.phoneNumber !== input.phoneNumber)
      await this.firebase.updateUser(user.uid, {
        email,
        phoneNumber: input.phoneNumber,
        displayName: input.displayName,
      });
    try {
      const accountInput = {
        firebaseUid: user.uid,
        phoneNumber: input.phoneNumber,
        email,
        displayName: input.displayName,
        status: 'active' as const,
        isSuperAdmin: false,
        isOwner: false,
        roleIds: roles.map((role) => role._id),
        createdAt: this.clock.now(),
        updatedAt: this.clock.now(),
      };
      const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
      const account = auditEnabled
        ? await this.transaction.run(async (session) => {
            const created = await this.repository.insertAccount(accountInput, session);
            await this.audit!.record(
              {
                action: 'staff.invite',
                actor: this.actor(principal),
                target: { type: 'staff', id: created._id.toHexString() },
                metadata: { roleCount: created.roleIds.length },
              },
              session,
            );
            return created;
          })
        : await this.repository.insertAccount(accountInput);
      return this.present(account);
    } catch (error) {
      if (error instanceof MongoServerError && error.code === 11000)
        throw new AppError('STAFF_ALREADY_EXISTS', 'Staff member already exists', HttpStatus.CONFLICT);
      throw error;
    }
  }

  async update(
    idValue: string,
    principal: StaffPrincipal,
    input: { displayName?: string; roleIds?: string[] },
  ) {
    const account = await this.find(idValue);
    this.protect(account, principal, false);
    const update: { displayName?: string; roleIds?: ObjectId[]; updatedAt: Date } = {
      updatedAt: this.clock.now(),
    };
    if (input.displayName !== undefined) update.displayName = input.displayName;
    if (input.roleIds !== undefined)
      update.roleIds = (await this.activeRoles(input.roleIds)).map((role) => role._id);
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    if (auditEnabled)
      await this.transaction.run(async (session) => {
        await this.repository.updateAccount(account._id, update, session);
        await this.audit!.record(
          {
            action: 'staff.update',
            actor: this.actor(principal),
            target: { type: 'staff', id: account._id.toHexString() },
            metadata: {
              roleCount: update.roleIds?.length ?? account.roleIds.length,
              changedFields: Object.keys(input).join(','),
            },
          },
          session,
        );
      });
    else await this.repository.updateAccount(account._id, update);
    return this.present(await this.find(idValue));
  }

  async disable(idValue: string, principal: StaffPrincipal) {
    const account = await this.find(idValue);
    this.protect(account, principal, true);
    const now = this.clock.now();
    await this.transaction.run(async (session) => {
      await this.repository.updateAccount(account._id, { status: 'disabled', updatedAt: now }, session);
      const revoked = await this.repository.revokeSessions(account._id, now, session);
      if (this.audit && (await this.audit.isAvailable()))
        await this.audit.record(
          {
            action: 'staff.disable',
            actor: this.actor(principal),
            target: { type: 'staff', id: account._id.toHexString() },
            metadata: { revokedSessions: revoked.modifiedCount },
          },
          session,
        );
    });
    return this.present(await this.find(idValue));
  }

  async enable(idValue: string, principal: StaffPrincipal) {
    const account = await this.find(idValue);
    this.protect(account, principal, false);
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    if (auditEnabled)
      await this.transaction.run(async (session) => {
        await this.repository.updateAccount(
          account._id,
          { status: 'active', updatedAt: this.clock.now() },
          session,
        );
        await this.audit!.record(
          {
            action: 'staff.enable',
            actor: this.actor(principal),
            target: { type: 'staff', id: account._id.toHexString() },
            metadata: {},
          },
          session,
        );
      });
    else await this.repository.updateAccount(account._id, { status: 'active', updatedAt: this.clock.now() });
    return this.present(await this.find(idValue));
  }

  private async activeRoles(values: string[]) {
    if (values.length > 20 || new Set(values).size !== values.length)
      throw new AppError('ROLE_NOT_FOUND', 'Role not found', HttpStatus.UNPROCESSABLE_ENTITY);
    const ids = values.map((value) => this.access.parseRoleId(value));
    const roles = await this.roles.findByIds(ids);
    if (roles.length !== ids.length || roles.some((role) => role.status !== 'active'))
      throw new AppError('ROLE_NOT_FOUND', 'Role not found', HttpStatus.UNPROCESSABLE_ENTITY);
    return roles;
  }

  private async find(value: string) {
    const id = this.access.parseRoleId(value);
    const account = await this.repository.findById(id);
    if (!account) throw new AppError('NOT_FOUND', 'Staff member not found', HttpStatus.NOT_FOUND);
    return account;
  }

  private protect(
    account: { _id: ObjectId; isSuperAdmin: boolean },
    principal: StaffPrincipal,
    selfCheck: boolean,
  ) {
    if (account.isSuperAdmin || (selfCheck && account._id.toHexString() === principal.staffId))
      throw new AppError('STAFF_PROTECTED', 'Staff member is protected', HttpStatus.FORBIDDEN);
  }

  private present(
    account: Awaited<ReturnType<StaffRepository['findById']>> extends infer T ? Exclude<T, null> : never,
  ) {
    return {
      id: account._id.toHexString(),
      firebaseUid: account.firebaseUid,
      phoneNumber: account.phoneNumber,
      email: account.email,
      displayName: account.displayName,
      status: account.status,
      isSuperAdmin: account.isSuperAdmin,
      isOwner: account.isOwner,
      roleIds: account.roleIds.map((id) => id.toHexString()),
      lastSignInAt: account.lastSignInAt?.toISOString(),
    };
  }

  private actor(principal?: StaffPrincipal) {
    return principal
      ? { type: 'staff' as const, staffId: new ObjectId(principal.staffId) }
      : { type: 'system' as const };
  }
}
