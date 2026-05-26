import {
  Body,
  Controller,
  HttpCode,
  HttpStatus,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { AuthResponseDto, UserResponseDto } from './dto/auth-response.dto';
import { JwtRefreshGuard } from './guards/jwt-refresh.guard';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { CurrentUser, Public } from "./decorators/auth.decorators";
import type { JwtPayload, RefreshTokenPayload } from './interfaces/jwt-payload.interface';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  // ── POST /auth/signup ──────────────────────────────────────────────────────

  @Public()
  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  async signup(
    @Body() dto: SignupDto,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    const meta = this.extractMeta(req);
    const { user, tokens } = await this.authService.signup(dto, meta);

    return new AuthResponseDto({
      user: new UserResponseDto(user),
      ...tokens,
    });
  }

  // ── POST /auth/login ───────────────────────────────────────────────────────

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body() dto: LoginDto,
    @Req() req: Request,
  ): Promise<AuthResponseDto> {
    const meta = this.extractMeta(req);
    const { user, tokens } = await this.authService.login(dto, meta);

    return new AuthResponseDto({
      user: new UserResponseDto(user),
      ...tokens,
    });
  }

  // ── POST /auth/refresh ─────────────────────────────────────────────────────
  // Protected by JwtRefreshGuard — validates refresh token JWT via
  // JwtRefreshStrategy and populates request.user with RefreshTokenPayload.

  @Public() // skip JwtAuthGuard (access token not required here)
  @UseGuards(JwtRefreshGuard)
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  async refresh(
    @Req()
    req: Request & {
      user: RefreshTokenPayload & { rawToken: string };
    },
  ): Promise<{ accessToken: string; refreshToken: string; expiresIn: number }> {
    const meta = this.extractMeta(req);
    return this.authService.refresh(req.user, meta);
  }

  // ── POST /auth/logout ──────────────────────────────────────────────────────
  // Requires valid access token. Revokes the refresh token family embedded
  // in the request body so the client cannot refresh after logout.

  @UseGuards(JwtAuthGuard)
  @Post('logout')
  @HttpCode(HttpStatus.OK)
  async logout(
    @CurrentUser() user: JwtPayload,
    @Body('family') family: string,
  ): Promise<{ message: string }> {
    await this.authService.logout(user.sub, family);
    return { message: 'Logged out successfully' };
  }

  // ── POST /auth/logout-all ──────────────────────────────────────────────────
  // Revokes every active refresh token for the user (all devices).

  @UseGuards(JwtAuthGuard)
  @Post('logout-all')
  @HttpCode(HttpStatus.OK)
  async logoutAll(
    @CurrentUser() user: JwtPayload,
  ): Promise<{ message: string; sessionsRevoked: number }> {
    const { count } = await this.authService.logoutAll(user.sub);
    return {
      message: 'Logged out from all devices',
      sessionsRevoked: count,
    };
  }

  // ── Utility ────────────────────────────────────────────────────────────────

  private extractMeta(req: Request): {
    userAgent?: string;
    ipAddress?: string;
  } {
    return {
      userAgent: req.headers['user-agent'],
      // Respect X-Forwarded-For when behind a reverse proxy
      ipAddress:
        (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ??
        req.socket.remoteAddress,
    };
  }
}
