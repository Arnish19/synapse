import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Applied only to POST /auth/refresh.
 * Validates the refresh token JWT using JwtRefreshStrategy and
 * attaches the decoded payload (+ rawToken) to request.user.
 */
@Injectable()
export class JwtRefreshGuard extends AuthGuard('jwt-refresh') {}
