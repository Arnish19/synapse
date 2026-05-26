import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { Request } from 'express';
import { RefreshTokenPayload } from '../interfaces/jwt-payload.interface';
import { Env } from '../../config/env.validation';

@Injectable()
export class JwtRefreshStrategy extends PassportStrategy(
  Strategy,
  'jwt-refresh',
) {
  constructor(private readonly config: ConfigService<Env, true>) {
    super({
      jwtFromRequest: ExtractJwt.fromBodyField('refreshToken'),
      ignoreExpiration: false,
      secretOrKey: config.get('JWT_REFRESH_SECRET', { infer: true }),
      passReqToCallback: true, // we need the raw token for hash comparison
    });
  }

  async validate(
    req: Request,
    payload: RefreshTokenPayload,
  ): Promise<RefreshTokenPayload & { rawToken: string }> {
    const rawToken = req.body?.refreshToken as string | undefined;

    if (!rawToken) {
      throw new UnauthorizedException('Refresh token missing');
    }

    // Pass raw token along so AuthService can hash-compare it against the DB
    return { ...payload, rawToken };
  }
}
