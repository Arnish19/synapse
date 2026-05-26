import {
  createParamDecorator,
  ExecutionContext,
  SetMetadata,
} from '@nestjs/common';
import { OrgRole } from '@prisma/client';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

// ── @CurrentUser ─────────────────────────────────────────────────────────────
// Extracts the authenticated user (set by JwtAuthGuard) from the request.
// Usage: @CurrentUser() user: JwtPayload
export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): JwtPayload => {
    const request = ctx.switchToHttp().getRequest();
    return request.user as JwtPayload;
  },
);

// ── @Roles ────────────────────────────────────────────────────────────────────
// Marks a route with required org roles. Read by RolesGuard.
// Usage: @Roles(OrgRole.ADMIN, OrgRole.OWNER)
export const ROLES_KEY = 'roles';
export const Roles = (...roles: OrgRole[]) => SetMetadata(ROLES_KEY, roles);

// ── @Public ───────────────────────────────────────────────────────────────────
// Marks a route as publicly accessible, bypassing JwtAuthGuard.
// Usage: @Public()
export const IS_PUBLIC_KEY = 'isPublic';
export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);

// ── @OrgId ────────────────────────────────────────────────────────────────────
// Extracts :orgId from the route params.
// Usage: @OrgId() orgId: string
export const OrgId = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): string => {
    const request = ctx.switchToHttp().getRequest();
    return request.params.orgId as string;
  },
);
