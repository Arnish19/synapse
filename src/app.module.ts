import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR, APP_PIPE } from '@nestjs/core';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ValidationPipe } from '@nestjs/common';

import { validate } from './config/env.validation';
import { PrismaModule } from './prisma/prisma.module';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { AuthModule } from './auth/auth.module';
import { JwtAuthGuard } from './auth/guards/jwt-auth.guard';
import { AppController } from './app.controller';

@Module({
  imports: [
    // ── Config ──────────────────────────────────────────────────────────────
    ConfigModule.forRoot({
      isGlobal: true,
      validate,              // Zod validation on startup — fails fast
      cache: true,
    }),

    // ── Rate limiting ────────────────────────────────────────────────────────
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,          // 1 minute window
        limit: 100,           // 100 requests per IP per window
      },
    ]),

    // ── Core infrastructure ──────────────────────────────────────────────────
    PrismaModule,

    // ── Domain modules ───────────────────────────────────────────────────────
    AuthModule,
    // UsersModule,           ← add as you build them
    // OrganizationsModule,
  ],

  controllers: [AppController],

  providers: [
    // ── Global validation pipe ───────────────────────────────────────────────
    // Applied before every route handler. Strips unknown properties,
    // transforms primitives (e.g. "true" → true), and throws 400 on failure.
    {
      provide: APP_PIPE,
      useValue: new ValidationPipe({
        whitelist: true,           // strip properties without decorators
        forbidNonWhitelisted: true,// throw if extra properties are sent
        transform: true,           // auto-transform payloads to DTO instances
        transformOptions: {
          enableImplicitConversion: false, // explicit only — safer
        },
        stopAtFirstError: false,   // return ALL validation errors at once
      }),
    },

    // ── Global auth guard ────────────────────────────────────────────────────
    // Every route is protected by default. Use @Public() to opt out.
    {
      provide: APP_GUARD,
      useClass: JwtAuthGuard,
    },

    // ── Global rate limit guard ──────────────────────────────────────────────
    {
      provide: APP_GUARD,
      useClass: ThrottlerGuard,
    },

    // ── Global exception filter ──────────────────────────────────────────────
    {
      provide: APP_FILTER,
      useClass: GlobalExceptionFilter,
    },
  ],
})
export class AppModule {}
