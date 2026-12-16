import { Injectable, UnauthorizedException } from '@nestjs/common';
import type { CanActivate, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { isUUID } from 'class-validator';
import type { Request } from 'express';
import { SessionsRepository } from '../../modules/auth/sessions.repository';
import { UsersRepository } from '../../modules/users/users.repository';
import { IS_OPTIONAL_AUTH_KEY } from '../decorators/optional-auth.decorator';
import { IS_PUBLIC_KEY } from '../decorators/public.decorator';
import type { AuthenticatedUser } from '../types/authenticated-user';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly jwt: JwtService,
    private readonly sessions: SessionsRepository,
    private readonly users: UsersRepository,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    const request = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthenticatedUser }>();
    // Never trust a pre-populated identity from another middleware.
    delete request.user;
    const authorization = request.headers.authorization;
    if (
      authorization === undefined &&
      this.reflector.getAllAndOverride<boolean>(IS_OPTIONAL_AUTH_KEY, targets)
    ) {
      return true;
    }
    if (typeof authorization !== 'string') {
      throw new UnauthorizedException('Bearer token required');
    }
    const match =
      /^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/i.exec(
        authorization,
      );
    if (!match?.[1]) throw new UnauthorizedException('Invalid bearer token');

    let claims: Record<string, unknown>;
    try {
      claims = await this.jwt.verifyAsync<Record<string, unknown>>(match[1], {
        algorithms: ['HS256'],
      });
    } catch {
      throw new UnauthorizedException('Invalid access token');
    }
    if (
      typeof claims.sub !== 'string' ||
      !isUUID(claims.sub) ||
      typeof claims.sid !== 'string' ||
      !isUUID(claims.sid) ||
      typeof claims.exp !== 'number' ||
      !Number.isSafeInteger(claims.exp) ||
      claims.exp <= Math.floor(Date.now() / 1000)
    ) {
      throw new UnauthorizedException('Invalid access token');
    }
    const session = await this.sessions.findActiveById(
      claims.sid,
      claims.sub,
      new Date(),
    );
    if (!session) throw new UnauthorizedException('Session is inactive');
    const user = await this.users.findById(claims.sub);
    if (!user) throw new UnauthorizedException('User not found');
    // Role claims are deliberately ignored: authorization uses current DB state.
    request.user = { id: user.id, sessionId: session.id, role: user.role };
    return true;
  }
}
