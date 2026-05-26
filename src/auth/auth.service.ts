import {
  ConflictException,
  Injectable,
  InternalServerErrorException,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { randomUUID } from 'crypto';

import { PrismaService } from '../prisma/prisma.service';

import {
  AuthTokens,
  AuthenticatedUser,
  JwtPayload,
  RefreshTokenPayload,
} from './interfaces/jwt-payload.interface';

import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  // ────────────────────────────────────────────────────────────────────────────
  // SIGNUP
  // ────────────────────────────────────────────────────────────────────────────

  async signup(
    dto: SignupDto,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<{ user: AuthenticatedUser; tokens: AuthTokens }> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: { id: true },
    });

    if (existing) {
      throw new ConflictException(
        'An account with this email already exists',
      );
    }

    const passwordHash = await this.hashPassword(dto.password);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        passwordHash,
        displayName: dto.displayName,
        timezone: dto.timezone ?? 'UTC',
      },
      select: this.safeUserSelect(),
    });

    const tokens = await this.issueTokens(user.id, user.email, meta);

    this.logger.log(`User signed up: ${user.id}`);

    return {
      user: this.toAuthenticatedUser(user),
      tokens,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  // LOGIN
  // ────────────────────────────────────────────────────────────────────────────

  async login(
    dto: LoginDto,
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<{ user: AuthenticatedUser; tokens: AuthTokens }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      select: {
        ...this.safeUserSelect(),
        passwordHash: true,
      },
    });

    const passwordValid = await bcrypt.compare(
      dto.password,
      user?.passwordHash ??
        '$2b$12$invalidhashfortimingnomatch00000000000000000',
    );

    if (!user || !passwordValid || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.issueTokens(user.id, user.email, meta);

    this.logger.log(`User logged in: ${user.id}`);

    return {
      user: this.toAuthenticatedUser(user),
      tokens,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  // REFRESH TOKEN
  // ────────────────────────────────────────────────────────────────────────────

  async refresh(
    payload: RefreshTokenPayload & { rawToken: string },
    meta: { userAgent?: string; ipAddress?: string },
  ): Promise<AuthTokens> {
    const { sub: userId, family, jti, rawToken } = payload;

    const stored = await this.prisma.refreshToken.findFirst({
      where: {
        id: jti,
        userId,
      },
    });

    if (!stored) {
      await this.revokeFamily(userId, family);

      throw new UnauthorizedException(
        'Refresh token not recognised',
      );
    }

    if (stored.revokedAt) {
      await this.revokeFamily(userId, family);

      throw new UnauthorizedException(
        'Refresh token reuse detected',
      );
    }

    if (stored.expiresAt < new Date()) {
      await this.prisma.refreshToken.update({
        where: { id: jti },
        data: {
          revokedAt: new Date(),
        },
      });

      throw new UnauthorizedException(
        'Refresh token expired',
      );
    }

    const hashValid = await bcrypt.compare(
      rawToken,
      stored.tokenHash,
    );

    if (!hashValid) {
      await this.revokeFamily(userId, family);

      throw new UnauthorizedException(
        'Refresh token invalid',
      );
    }

    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        isActive: true,
        deletedAt: true,
      },
    });

    if (!user || !user.isActive || user.deletedAt) {
      throw new UnauthorizedException(
        'User account inactive',
      );
    }

    await this.prisma.refreshToken.update({
      where: { id: jti },
      data: {
        revokedAt: new Date(),
      },
    });

    return this.issueTokens(
      user.id,
      user.email,
      meta,
      family,
    );
  }

  // ────────────────────────────────────────────────────────────────────────────
  // LOGOUT
  // ────────────────────────────────────────────────────────────────────────────

  async logout(
    userId: string,
    family: string,
  ): Promise<void> {
    await this.revokeFamily(userId, family);
  }

  async logoutAll(
    userId: string,
  ): Promise<{ count: number }> {
    const result =
      await this.prisma.refreshToken.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });

    return {
      count: result.count,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  // TOKEN ISSUING
  // ────────────────────────────────────────────────────────────────────────────

  private async issueTokens(
    userId: string,
    email: string,
    meta: { userAgent?: string; ipAddress?: string },
    existingFamily?: string,
  ): Promise<AuthTokens> {
    const family = existingFamily ?? randomUUID();
    const jti = randomUUID();

    // ACCESS TOKEN
    const accessPayload: JwtPayload = {
      sub: userId,
      email,
    };

    const accessToken = this.jwt.sign(accessPayload, {
      secret: this.config.get<string>('JWT_ACCESS_SECRET'),
      expiresIn: 900,
    });

    // REFRESH TOKEN
    const refreshPayload: RefreshTokenPayload = {
      sub: userId,
      family,
      jti,
    };

    const rawRefreshToken = this.jwt.sign(
      refreshPayload,
      {
        secret: this.config.get<string>(
          'JWT_REFRESH_SECRET',
        ),
        expiresIn: 2592000,
      },
    );

    const tokenHash =
      await this.hashPassword(rawRefreshToken);

    const expiresAt = new Date(
      Date.now() + 2592000 * 1000,
    );

    await this.prisma.refreshToken.create({
      data: {
        id: jti,
        userId,
        tokenHash,
        family,
        userAgent: meta.userAgent,
        ipAddress: meta.ipAddress,
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
      expiresIn: 900,
    };
  }

  // ────────────────────────────────────────────────────────────────────────────
  // HELPERS
  // ────────────────────────────────────────────────────────────────────────────

  private async revokeFamily(
    userId: string,
    family: string,
  ): Promise<void> {
    await this.prisma.refreshToken.updateMany({
      where: {
        userId,
        family,
        revokedAt: null,
      },
      data: {
        revokedAt: new Date(),
      },
    });
  }

  private async hashPassword(
    plain: string,
  ): Promise<string> {
    return bcrypt.hash(plain, 12);
  }

  private safeUserSelect() {
    return {
      id: true,
      email: true,
      displayName: true,
      avatarUrl: true,
      isVerified: true,
      isActive: true,
      timezone: true,
      createdAt: true,
      deletedAt: true,
    } as const;
  }

  private toAuthenticatedUser(user: {
    id: string;
    email: string;
    displayName: string;
    avatarUrl: string | null;
    isVerified: boolean;
  }): AuthenticatedUser {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      avatarUrl: user.avatarUrl,
      isVerified: user.isVerified,
    };
  }
}