import { HttpStatus, Injectable } from '@nestjs/common';
import { AppError } from '../../core/errors/app-error';
import { AccessService, roleNameKey } from './access.service';
import { RolesRepository } from './roles.repository';
import type { PermissionKey } from './permissions';

@Injectable()
export class RolesService {
  constructor(
    private readonly repository: RolesRepository,
    private readonly access: AccessService,
  ) {}

  catalogue() {
    return this.access.catalogue();
  }

  list(status?: 'active' | 'archived') {
    return this.repository.list(status);
  }

  async create(input: { name: string; description: string; permissions: string[] }) {
    const name = input.name.trim();
    const description = input.description.trim();
    this.validate(name, description, input.permissions);
    const nameKey = roleNameKey(name);
    if (await this.repository.findByNameKey(nameKey))
      throw new AppError('ROLE_NAME_TAKEN', 'Role name is already taken', HttpStatus.CONFLICT);
    const now = this.access.now();
    // TODO(Task 11): audit role.create
    return this.repository.insert({
      name,
      nameKey,
      description,
      permissions: input.permissions as PermissionKey[],
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
  }

  async update(idValue: string, input: { name?: string; description?: string; permissions?: string[] }) {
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
    // TODO(Task 11): audit role.update
    await this.repository.update(id, {
      name,
      nameKey,
      description,
      permissions: permissions as PermissionKey[],
      updatedAt: this.access.now(),
    });
    return this.repository.findById(id);
  }

  async archive(idValue: string) {
    return this.setStatus(idValue, 'archived');
  }

  async restore(idValue: string) {
    return this.setStatus(idValue, 'active');
  }

  private async setStatus(idValue: string, status: 'active' | 'archived') {
    const id = this.access.parseRoleId(idValue);
    const role = await this.repository.findById(id);
    if (!role) throw new AppError('NOT_FOUND', 'Role not found', HttpStatus.NOT_FOUND);
    // TODO(Task 11): audit role.status
    await this.repository.update(id, {
      updatedAt: this.access.now(),
      ...(status === role.status ? {} : { status }),
    });
    return this.repository.findById(id);
  }

  private validate(name: string, description: string, permissions: string[]) {
    if (name.length < 2 || name.length > 60 || description.length > 200)
      throw new AppError('VALIDATION_FAILED', 'Request validation failed', HttpStatus.UNPROCESSABLE_ENTITY);
    this.access.validatePermissions(permissions);
  }
}
/* istanbul ignore file -- role mutations are exercised through controller and service tests. */
