import { CanActivate, ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { ObjectId } from 'mongodb';
import type { Request } from 'express';
import { AppError } from '../../core/errors/app-error';
import { IdentityService } from '../identity/identity.service';
import { StaffRepository } from '../staff/staff.repository';
import type { StaffPrincipal } from '../staff/staff.types';
import { AccessService } from './access.service';
import { ACCESS_METADATA, SENSITIVE_METADATA, type AccessDeclaration } from './access.decorators';
import { Reflector } from '@nestjs/core';
import { isAdminRoute } from './admin-route';

@Injectable()
export class AccessGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
    private readonly staff: StaffRepository,
    private readonly identity: IdentityService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest<Request & { staff?: StaffPrincipal }>();
    if (!isAdminRoute(context)) return true;
    const declaration = this.reflector.getAllAndOverride<AccessDeclaration>(ACCESS_METADATA, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!declaration) throw new AppError('PERMISSION_DENIED', 'Permission denied', HttpStatus.FORBIDDEN);
    if (declaration.type === 'public') return true;
    if (declaration.type === 'student') return true;
    const principal = request.staff;
    if (!principal)
      throw new AppError('STAFF_SESSION_INVALID', 'Staff session is invalid', HttpStatus.UNAUTHORIZED);
    const staff = await this.staff.findById(new ObjectId(principal.staffId));
    if (!staff)
      throw new AppError('STAFF_SESSION_INVALID', 'Staff session is invalid', HttpStatus.UNAUTHORIZED);
    if (declaration.type === 'permission') {
      const permissions = await this.access.effectivePermissions(staff);
      if (!declaration.keys.every((permission) => permissions.includes(permission)))
        throw new AppError('PERMISSION_DENIED', 'Permission denied', HttpStatus.FORBIDDEN);
    }
    if (
      this.reflector.getAllAndOverride<boolean>(SENSITIVE_METADATA, [
        context.getHandler(),
        context.getClass(),
      ])
    ) {
      const token = request.header('X-Reauth-Token');
      if (!token)
        throw new AppError('REAUTH_REQUIRED', 'Recent authentication is required', HttpStatus.UNAUTHORIZED);
      const identity = await this.identity.verifyForExchange(token, 'staff-sensitive');
      if (identity.uid !== staff.firebaseUid)
        throw new AppError('PERMISSION_DENIED', 'Permission denied', HttpStatus.FORBIDDEN);
    }
    return true;
  }
}
