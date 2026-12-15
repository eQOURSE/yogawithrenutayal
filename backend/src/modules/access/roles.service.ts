import { HttpStatus, Injectable, Optional } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import { AppError } from '../../core/errors/app-error';
import { AccessService, roleNameKey } from './access.service';
import { RolesRepository } from './roles.repository';
import type { PermissionKey } from './permissions';
import { TransactionRunner } from '../../core/database/transaction-runner';
import { AuditService } from '../audit/audit.service';
import type { StaffPrincipal } from '../staff/staff.types';

@Injectable()
export class RolesService {
  constructor(
    private readonly repository: RolesRepository,
    private readonly access: AccessService,
    @Optional() private readonly transaction?: TransactionRunner,
    @Optional() private readonly audit?: AuditService,
  ) {}

  catalogue() {
    return this.access.catalogue();
  }

  list(status?: 'active' | 'archived') {
    return this.repository.list(status).then((roles) => roles.map((role) => this.present(role)));
  }

  async create(
    input: { name: string; description: string; permissions: string[] },
    principal?: StaffPrincipal,
  ) {
    const name = input.name.trim();
    const description = input.description.trim();
    this.validate(name, description, input.permissions);
    const nameKey = roleNameKey(name);
    if (await this.repository.findByNameKey(nameKey))
      throw new AppError('ROLE_NAME_TAKEN', 'Role name is already taken', HttpStatus.CONFLICT);
    const now = this.access.now();
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    const insert = {
      name,
      nameKey,
      description,
      permissions: input.permissions as PermissionKey[],
      status: 'active' as const,
      createdAt: now,
      updatedAt: now,
    };
    const role =
      this.transaction && this.audit && auditEnabled
        ? await this.transaction.run(async (session) => {
            const created = await this.repository.insert(insert, session);
            await this.audit!.record(
              {
                action: 'role.create',
                actor: this.actor(principal),
                target: { type: 'role', id: created._id.toHexString() },
                metadata: { permissionCount: created.permissions.length },
              },
              session,
            );
            return created;
          })
        : await this.repository.insert(insert);
    return this.present(role);
  }

  async update(
    idValue: string,
    input: { name?: string; description?: string; permissions?: string[] },
    principal?: StaffPrincipal,
  ) {
    const id = this.access.parseRoleId(idValue);
    const role = await this.repository.findById(id);
    if (!role) throw new AppError('NOT_FOUND', 'Role not found', HttpStatus.NOT_FOUND);
    if (role.status === 'archived')
      throw new AppError('ROLE_ARCHIVED', 'Role is archived', HttpStatus.CONFLICT);
    const name = input.name?.trim() ?? role.name;
    const description = input.description?.trim() ?? role.description;
    const permissions = input.permissions ?? role.permissions;
    this.validate(name, description, permissions);
    const nameKey = roleNameKey(name);
    const duplicate = await this.repository.findByNameKey(nameKey);
    if (duplicate && !duplicate._id.equals(id))
      throw new AppError('ROLE_NAME_TAKEN', 'Role name is already taken', HttpStatus.CONFLICT);
    const update = {
      name,
      nameKey,
      description,
      permissions: permissions as PermissionKey[],
      updatedAt: this.access.now(),
    };
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    if (this.transaction && this.audit && auditEnabled)
      await this.transaction.run(async (session) => {
        await this.repository.update(id, update, session);
        await this.audit!.record(
          {
            action: 'role.update',
            actor: this.actor(principal),
            target: { type: 'role', id: id.toHexString() },
            metadata: { permissionCount: permissions.length, changedFields: Object.keys(input).join(',') },
          },
          session,
        );
      });
    else await this.repository.update(id, update);
    const updated = await this.repository.findById(id);
    if (!updated) throw new AppError('NOT_FOUND', 'Role not found', HttpStatus.NOT_FOUND);
    return this.present(updated);
  }

  async archive(idValue: string, principal?: StaffPrincipal) {
    return this.setStatus(idValue, 'archived', principal);
  }

  async restore(idValue: string, principal?: StaffPrincipal) {
    return this.setStatus(idValue, 'active', principal);
  }

  private async setStatus(idValue: string, status: 'active' | 'archived', principal?: StaffPrincipal) {
    const id = this.access.parseRoleId(idValue);
    const role = await this.repository.findById(id);
    if (!role) throw new AppError('NOT_FOUND', 'Role not found', HttpStatus.NOT_FOUND);
    if (status === role.status) return this.present(role);
    const update = {
      updatedAt: this.access.now(),
      status,
    };
    const auditEnabled = this.audit ? await this.audit.isAvailable() : false;
    if (this.transaction && this.audit && auditEnabled)
      await this.transaction.run(async (session) => {
        await this.repository.update(id, update, session);
        await this.audit!.record(
          {
            action: status === 'archived' ? 'role.archive' : 'role.restore',
            actor: this.actor(principal),
            target: { type: 'role', id: id.toHexString() },
            metadata: { permissionCount: role.permissions.length },
          },
          session,
        );
      });
    else await this.repository.update(id, update);
    const updated = await this.repository.findById(id);
    if (!updated) throw new AppError('NOT_FOUND', 'Role not found', HttpStatus.NOT_FOUND);
    return this.present(updated);
  }

  private validate(name: string, description: string, permissions: string[]) {
    if (name.length < 2 || name.length > 60 || description.length > 200)
      throw new AppError('VALIDATION_FAILED', 'Request validation failed', HttpStatus.UNPROCESSABLE_ENTITY);
    this.access.validatePermissions(permissions);
  }

  private present(role: NonNullable<Awaited<ReturnType<RolesRepository['findById']>>>) {
    return {
      id: role._id.toHexString(),
      name: role.name,
      description: role.description,
      permissions: role.permissions,
      status: role.status,
      createdAt: role.createdAt.toISOString(),
      updatedAt: role.updatedAt.toISOString(),
    };
  }

  private actor(principal?: StaffPrincipal) {
    return principal
      ? { type: 'staff' as const, staffId: new ObjectId(principal.staffId) }
      : { type: 'system' as const };
  }
}
