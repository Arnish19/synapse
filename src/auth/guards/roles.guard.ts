import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { OrgRole } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ROLES_KEY } from '../decorators/auth.decorators';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

/**
 * Checks that the authenticated user holds one of the required OrgRole values
 * for the organization identified by :orgId in the route params.
 *
 * Must be applied AFTER JwtAuthGuard (request.user must already be set).
 *
 * Usage:
 *   @UseGuards(JwtAuthGuard, RolesGuard)
 *   @Roles(OrgRole.ADMIN, OrgRole.OWNER)
 *   @Get('sensitive-action')
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly prisma: PrismaService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const requiredRoles = this.reflector.getAllAndOverride<OrgRole[]>(
      ROLES_KEY,
      [context.getHandler(), context.getClass()],
    );

    // No @Roles decorator → no role restriction
    if (!requiredRoles || requiredRoles.length === 0) return true;

    const request = context.switchToHttp().getRequest<{
      user: JwtPayload;
      params: { orgId?: string };
    }>();

    const { user, params } = request;
    const orgId = params.orgId;

    if (!orgId) {
      throw new ForbiddenException(
        'Cannot determine organization from request',
      );
    }

    const membership = await this.prisma.orgMember.findUnique({
      where: {
        userId_orgId: { userId: user.sub, orgId },
      },
      select: { role: true, deletedAt: true },
    });

    if (!membership || membership.deletedAt) {
      throw new ForbiddenException('You are not a member of this organization');
    }

    if (!requiredRoles.includes(membership.role)) {
      throw new ForbiddenException(
        `Required role: ${requiredRoles.join(' or ')}. Your role: ${membership.role}`,
      );
    }

    return true;
  }
}
