/* eslint-disable @typescript-eslint/unbound-method -- Methods asserted below are Jest mocks or spies. */
import {
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createHash } from 'node:crypto';
import type { DataSource, EntityManager } from 'typeorm';
import { PasswordService } from '../../common/security/password.service';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user-role.enum';
import type { UsersRepository } from '../users/users.repository';
import { AuthService } from './auth.service';
import { AuthSession } from './entities/auth-session.entity';
import type { SessionsRepository } from './sessions.repository';

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';
const secret = 'a-test-secret-that-is-at-least-thirty-two-bytes';
const sha256 = (token: string) =>
  createHash('sha256').update(token).digest('hex');

describe('AuthService', () => {
  let users: jest.Mocked<UsersRepository>;
  let sessions: jest.Mocked<SessionsRepository>;
  let passwords: PasswordService;
  let service: AuthService;
  let user: User;
  let session: AuthSession;
  let transaction: jest.Mock;
  let saveUser: jest.Mock;
  let saveSession: jest.Mock;
  let jwt: JwtService;

  beforeEach(() => {
    user = Object.assign(new User(), {
      id: userId,
      email: 'user@example.com',
      displayName: 'User',
      passwordHash: 'private-password-hash',
      role: UserRole.USER,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    session = Object.assign(new AuthSession(), {
      id: sessionId,
      userId,
      refreshTokenHash: 'private-refresh-hash',
      expiresAt: new Date(Date.now() + 604800000),
      revokedAt: null,
      createdAt: new Date(),
      lastUsedAt: new Date(),
    });
    users = {
      findById: jest.fn(),
      findByEmailWithPassword: jest.fn(),
      findPage: jest.fn(),
      createUser: jest.fn(),
      updateDisplayName: jest.fn(),
      deleteAccountAtomically: jest.fn(),
    };
    sessions = {
      create: jest.fn(),
      findActiveById: jest.fn(),
      findActiveByUser: jest.fn(),
      rotateToken: jest.fn(),
      revoke: jest.fn(),
      deleteExpired: jest.fn(),
    };
    passwords = new PasswordService();
    jest.spyOn(passwords, 'hash').mockResolvedValue('argon2id-hash');
    jest.spyOn(passwords, 'verify').mockResolvedValue(true);
    jest.spyOn(passwords, 'verifyDummy').mockResolvedValue(undefined);
    jwt = new JwtService({
      secret,
      signOptions: { algorithm: 'HS256', issuer: 'test', audience: 'api' },
      verifyOptions: { algorithms: ['HS256'], issuer: 'test', audience: 'api' },
    });
    saveUser = jest.fn((input: Partial<User>) =>
      Promise.resolve(Object.assign(new User(), user, input)),
    );
    saveSession = jest.fn((input: Partial<AuthSession>) =>
      Promise.resolve(Object.assign(new AuthSession(), session, input)),
    );
    const manager = {
      getRepository: (entity: unknown) =>
        entity === User
          ? { create: (input: Partial<User>) => input, save: saveUser }
          : {
              create: (input: Partial<AuthSession>) => input,
              save: saveSession,
            },
    } as unknown as EntityManager;
    transaction = jest.fn(
      (work: (manager: EntityManager) => Promise<unknown>) => work(manager),
    );
    service = new AuthService(
      users,
      sessions,
      passwords,
      jwt,
      new ConfigService({
        auth: { accessTtlSeconds: 900, refreshTtlSeconds: 604800 },
      }),
      { transaction } as unknown as DataSource,
    );
    users.findByEmailWithPassword.mockResolvedValue(user);
    users.findById.mockResolvedValue(user);
    sessions.create.mockResolvedValue(session);
  });

  it('registers user + session through one transaction with a fixed regular role', async () => {
    const input = Object.assign(
      {
        email: 'USER@example.com',
        password: 'password with spaces  ',
        displayName: 'User',
      },
      { role: UserRole.ADMIN },
    );
    const result = await service.register(input);
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(passwords.hash).toHaveBeenCalledWith(input.password);
    expect(saveUser).toHaveBeenCalledWith({
      email: 'user@example.com',
      displayName: 'User',
      passwordHash: 'argon2id-hash',
      role: UserRole.USER,
    });
    expect(users.createUser).not.toHaveBeenCalled();
    expect(sessions.create).not.toHaveBeenCalled();
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.refreshToken).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(Buffer.from(result.refreshToken, 'base64url')).toHaveLength(32);
    expect(saveSession).toHaveBeenCalledWith(
      expect.objectContaining({
        userId,
        refreshTokenHash: sha256(result.refreshToken),
        revokedAt: null,
      }),
    );
    const claims = jwt.verify<Record<string, unknown>>(result.accessToken);
    expect(claims).toMatchObject({
      sub: userId,
      sid: sessionId,
      iss: 'test',
      aud: 'api',
    });
    expect((claims.exp as number) - (claims.iat as number)).toBe(900);
    expect(
      jwt.decode<{ role?: string }>(result.accessToken).role,
    ).toBeUndefined();
  });

  it('maps only the email unique constraint to a conflict', async () => {
    const input = {
      email: user.email,
      password: 'a long enough password',
      displayName: 'User',
    };
    saveUser.mockRejectedValue(
      Object.assign(new Error('duplicate'), {
        driverError: { code: '23505', constraint: 'UQ_users_email' },
      }),
    );
    await expect(service.register(input)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(saveSession).not.toHaveBeenCalled();
    const unrelated = Object.assign(new Error('duplicate session'), {
      driverError: {
        code: '23505',
        constraint: 'UQ_auth_sessions_refresh_hash',
      },
    });
    saveUser.mockRejectedValue(unrelated);
    await expect(service.register(input)).rejects.toBe(unrelated);
  });

  it('propagates session creation/signing failures to the registration transaction', async () => {
    const input = {
      email: user.email,
      password: 'a long enough password',
      displayName: 'User',
    };
    const error = new Error('session insert failed');
    saveSession.mockRejectedValue(error);
    await expect(service.register(input)).rejects.toBe(error);
    saveSession.mockResolvedValue(session);
    jest.spyOn(jwt, 'signAsync').mockRejectedValue(error);
    await expect(service.register(input)).rejects.toBe(error);
  });

  it('returns the same login error for an unknown email and incorrect password', async () => {
    const input = { email: user.email, password: 'a long enough password' };
    users.findByEmailWithPassword.mockResolvedValue(null);
    await expect(service.login(input)).rejects.toThrow(
      'Invalid email or password',
    );
    expect(passwords.verifyDummy).toHaveBeenCalledWith(input.password);
    users.findByEmailWithPassword.mockResolvedValue(user);
    jest.spyOn(passwords, 'verify').mockResolvedValue(false);
    await expect(service.login(input)).rejects.toThrow(
      'Invalid email or password',
    );
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('logs in with a new hashed refresh token and safe user projection', async () => {
    const before = Date.now();
    const result = await service.login({
      email: user.email,
      password: 'a long enough password',
    });
    const stored = sessions.create.mock.calls[0]![0];
    expect(stored.refreshTokenHash).toBe(sha256(result.refreshToken));
    expect(stored.refreshTokenHash).not.toBe(result.refreshToken);
    expect(stored.expiresAt.getTime()).toBeGreaterThanOrEqual(
      before + 604800000,
    );
    expect(stored.expiresAt.getTime()).toBeLessThanOrEqual(
      Date.now() + 604800000,
    );
    expect(result.user).not.toHaveProperty('passwordHash');
    expect(result.expiresIn).toBe(900);
  });

  it('rotates once atomically without changing the fixed session expiry', async () => {
    const token = 'a'.repeat(43);
    let unused = true;
    sessions.rotateToken.mockImplementation(() => {
      if (!unused) return Promise.resolve(null);
      unused = false;
      return Promise.resolve(session);
    });
    const originalExpiry = session.expiresAt.getTime();
    const results = await Promise.allSettled([
      service.refresh(token),
      service.refresh(token),
    ]);
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((r) => r.status === 'rejected')).toHaveLength(1);
    const success = results.find((r) => r.status === 'fulfilled');
    expect(success?.value.refreshToken).not.toBe(token);
    expect(sessions.rotateToken).toHaveBeenCalledWith(
      sha256(token),
      expect.stringMatching(/^[a-f0-9]{64}$/),
      expect.any(Date),
    );
    expect(session.expiresAt.getTime()).toBe(originalExpiry);
    expect(sessions.create).not.toHaveBeenCalled();
  });

  it('rejects invalid, expired and replayed refresh tokens', async () => {
    await expect(service.refresh('malformed')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    expect(sessions.rotateToken).not.toHaveBeenCalled();
    sessions.rotateToken.mockResolvedValue(null);
    await expect(service.refresh('a'.repeat(43))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('does not issue tokens after refresh if the user no longer exists', async () => {
    sessions.rotateToken.mockResolvedValue(session);
    users.findById.mockResolvedValue(null);
    await expect(service.refresh('a'.repeat(43))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('lists only safe session metadata', async () => {
    sessions.findActiveByUser.mockResolvedValue([session]);
    const result = await service.listSessions(userId);
    expect(result[0]).toEqual({
      id: sessionId,
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      expiresAt: session.expiresAt,
    });
    expect(result[0]).not.toHaveProperty('refreshTokenHash');
    expect(result[0]).not.toHaveProperty('userId');
  });

  it('revokes only the caller session on logout', async () => {
    await service.logout({ id: userId, sessionId, role: UserRole.USER });
    expect(sessions.revoke).toHaveBeenCalledWith(
      sessionId,
      userId,
      expect.any(Date),
    );
  });

  it('returns 404 for another user session without revoking it', async () => {
    sessions.findActiveById.mockResolvedValue(null);
    await expect(
      service.revokeSession(userId, sessionId),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(sessions.revoke).not.toHaveBeenCalled();
  });

  it('revokes an owned active session and handles a concurrent revocation', async () => {
    sessions.findActiveById.mockResolvedValue(session);
    sessions.revoke.mockResolvedValue(true);
    await expect(
      service.revokeSession(userId, sessionId),
    ).resolves.toBeUndefined();
    sessions.revoke.mockResolvedValue(false);
    await expect(
      service.revokeSession(userId, sessionId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
