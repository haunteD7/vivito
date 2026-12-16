/* eslint-disable @typescript-eslint/unbound-method -- Methods asserted below are Jest mocks or spies. */
import { UnauthorizedException } from '@nestjs/common';
import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import type { SessionsRepository } from '../../modules/auth/sessions.repository';
import { AuthSession } from '../../modules/auth/entities/auth-session.entity';
import type { UsersRepository } from '../../modules/users/users.repository';
import { User } from '../../modules/users/entities/user.entity';
import { UserRole } from '../../modules/users/entities/user-role.enum';
import { OptionalAuth } from '../decorators/optional-auth.decorator';
import { Public } from '../decorators/public.decorator';
import type { AuthenticatedUser } from '../types/authenticated-user';
import { JwtAuthGuard } from './jwt-auth.guard';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const secret = 'a-test-only-secret-that-is-at-least-32-bytes';

describe('JwtAuthGuard', () => {
  const jwt = new JwtService({
    secret,
    signOptions: {
      algorithm: 'HS256',
      issuer: 'test',
      audience: 'api',
      expiresIn: 900,
    },
    verifyOptions: { algorithms: ['HS256'], issuer: 'test', audience: 'api' },
  });
  let sessions: jest.Mocked<SessionsRepository>;
  let users: jest.Mocked<UsersRepository>;
  let guard: JwtAuthGuard;
  let request: Pick<Request, 'headers'> & { user?: AuthenticatedUser };
  let handler: () => void;
  let context: ExecutionContext;

  beforeEach(() => {
    sessions = {
      create: jest.fn(),
      findActiveById: jest.fn(),
      findActiveByUser: jest.fn(),
      rotateToken: jest.fn(),
      revoke: jest.fn(),
      deleteExpired: jest.fn(),
    };
    users = {
      findById: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      findPage: jest.fn(),
      createUser: jest.fn(),
      updateDisplayName: jest.fn(),
      deleteAccountAtomically: jest.fn(),
    };
    sessions.findActiveById.mockResolvedValue(
      Object.assign(new AuthSession(), { id: sessionId, userId }),
    );
    users.findById.mockResolvedValue(
      Object.assign(new User(), { id: userId, role: UserRole.USER }),
    );
    guard = new JwtAuthGuard(new Reflector(), jwt, sessions, users);
    request = { headers: {} };
    handler = () => undefined;
    context = {
      getHandler: () => handler,
      getClass: () => JwtAuthGuard,
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
  });

  function authorize(payload: object = { sub: userId, sid: sessionId }) {
    request.headers.authorization = `Bearer ${jwt.sign(payload)}`;
  }

  it('denies anonymous requests by default', async () => {
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('bypasses public routes even with an invalid Authorization header', async () => {
    Public()(handler);
    request.headers.authorization = 'invalid';
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(sessions.findActiveById).not.toHaveBeenCalled();
  });

  it('permits anonymous optional auth but rejects malformed present credentials', async () => {
    OptionalAuth()(handler);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    for (const value of [
      '',
      'Basic abc',
      'Bearer',
      'Bearer broken',
      'Bearer a.b.c extra',
    ]) {
      request.headers.authorization = value;
      await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
    }
  });

  it('checks session ownership and takes the current database role, not JWT role', async () => {
    authorize({ sub: userId, sid: sessionId, role: UserRole.ADMIN });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(sessions.findActiveById).toHaveBeenCalledWith(
      sessionId,
      userId,
      expect.any(Date),
    );
    expect(request.user).toEqual({
      id: userId,
      sessionId,
      role: UserRole.USER,
    });
  });

  it('authenticates valid credentials on an optional route', async () => {
    OptionalAuth()(handler);
    authorize();
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(request.user?.id).toBe(userId);
  });

  it('rejects revoked/expired sessions immediately', async () => {
    authorize();
    sessions.findActiveById.mockResolvedValue(null);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('rejects deleted users and discards a pre-populated request identity', async () => {
    authorize();
    request.user = { id: userId, sessionId, role: UserRole.ADMIN };
    users.findById.mockResolvedValue(null);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(request.user).toBeUndefined();
  });

  it.each([
    { sub: 'not-a-uuid', sid: sessionId },
    { sub: userId },
    { sub: userId, sid: 'not-a-uuid' },
  ])('rejects malformed claims %j', async (claims) => {
    authorize(claims);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.findActiveById).not.toHaveBeenCalled();
  });

  it('rejects JWTs without an expiration', async () => {
    request.headers.authorization = `Bearer ${new JwtService({ secret }).sign({
      sub: userId,
      sid: sessionId,
      iss: 'test',
      aud: 'api',
    })}`;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it.each([
    { issuer: 'other' },
    { audience: 'other' },
    { expiresIn: -1 },
    { algorithm: 'HS384' as const },
    { secret: 'wrong-signing-key' },
  ])('rejects invalid JWT verification options %j', async (options) => {
    request.headers.authorization = `Bearer ${jwt.sign({ sub: userId, sid: sessionId }, options)}`;
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.findActiveById).not.toHaveBeenCalled();
  });

  it('does not hide database failures as authentication failures', async () => {
    authorize();
    const error = new Error('database unavailable');
    sessions.findActiveById.mockRejectedValue(error);
    await expect(guard.canActivate(context)).rejects.toBe(error);
  });
});
