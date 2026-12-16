import { Global, Module, ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { Server } from 'node:http';
import { DataSource } from 'typeorm';
import { PasswordService } from '../../common/security/password.service';
import { User } from '../users/entities/user.entity';
import { UserRole } from '../users/entities/user-role.enum';
import { UsersRepository } from '../users/users.repository';
import { AuthModule } from './auth.module';
import { AuthSession } from './entities/auth-session.entity';
import { SessionsRepository } from './sessions.repository';

@Global()
@Module({
  providers: [{ provide: DataSource, useValue: {} }],
  exports: [DataSource],
})
class TestDatabaseModule {}

const userId = '11111111-1111-4111-8111-111111111111';
const sessionId = '22222222-2222-4222-8222-222222222222';

describe('AuthModule HTTP wiring (in-memory repositories)', () => {
  let app: INestApplication<Server>;
  let user: User;
  let session: AuthSession;
  let accessToken: string;
  const findById = jest.fn<Promise<User | null>, [string]>();
  const findByEmailWithPassword = jest.fn<Promise<User | null>, [string]>();
  const findPage = jest.fn();
  const findActiveById = jest.fn();
  const findActiveByUser = jest.fn();
  const revoke = jest.fn();

  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [
            () => ({
              auth: {
                secret: 'a-test-secret-at-least-thirty-two-bytes-long',
                issuer: 'test',
                audience: 'api',
                accessTtlSeconds: 900,
                refreshTtlSeconds: 604800,
              },
            }),
          ],
        }),
        TestDatabaseModule,
        AuthModule,
      ],
    })
      .overrideProvider(UsersRepository)
      .useValue({ findById, findByEmailWithPassword, findPage })
      .overrideProvider(SessionsRepository)
      .useValue({ findActiveById, findActiveByUser, revoke })
      .compile();
    app = module.createNestApplication<INestApplication<Server>>();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        whitelist: true,
        forbidNonWhitelisted: true,
      }),
    );
    await app.init();
    accessToken = app
      .get(JwtService)
      .sign({ sub: userId, sid: sessionId, role: UserRole.ADMIN });
  });

  beforeEach(() => {
    jest.clearAllMocks();
    user = Object.assign(new User(), {
      id: userId,
      email: 'user@example.com',
      passwordHash: 'private-password-hash',
      displayName: 'User',
      role: UserRole.USER,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    session = Object.assign(new AuthSession(), {
      id: sessionId,
      userId,
      refreshTokenHash: 'private-refresh-hash',
      revokedAt: null,
      createdAt: new Date(),
      lastUsedAt: new Date(),
      expiresAt: new Date(Date.now() + 600000),
    });
    findById.mockResolvedValue(user);
    findByEmailWithPassword.mockResolvedValue(user);
    findActiveById.mockResolvedValue(session);
    findActiveByUser.mockResolvedValue([session]);
    findPage.mockResolvedValue({
      items: [user],
      meta: { page: 1, limit: 20, total: 1, totalPages: 1 },
    });
    revoke.mockResolvedValue(true);
  });

  afterAll(async () => {
    await app?.close();
  });

  it('provides the shared password service without a circular module dependency', () => {
    expect(app.get(PasswordService)).toBeInstanceOf(PasswordService);
  });

  it('protects routes globally and resolves /users/me before /users/:id', async () => {
    await request(app.getHttpServer()).get('/api/v1/users/me').expect(401);
    const response = await request(app.getHttpServer())
      .get('/api/v1/users/me')
      .auth(accessToken, { type: 'bearer' })
      .expect(200);
    expect(response.body).toEqual({
      id: userId,
      email: user.email,
      displayName: 'User',
      role: UserRole.USER,
      createdAt: user.createdAt.toISOString(),
      updatedAt: user.updatedAt.toISOString(),
    });
  });

  it('runs JWT auth before roles and ignores a forged role claim', async () => {
    await request(app.getHttpServer()).get('/api/v1/users').expect(401);
    await request(app.getHttpServer())
      .get('/api/v1/users')
      .auth(accessToken, { type: 'bearer' })
      .expect(403);
    user.role = UserRole.ADMIN;
    const response = await request(app.getHttpServer())
      .get('/api/v1/users')
      .auth(accessToken, { type: 'bearer' })
      .expect(200);
    expect(JSON.stringify(response.body)).not.toContain('passwordHash');
  });

  it('applies ParseUUIDPipe for admin user and session identifiers', async () => {
    user.role = UserRole.ADMIN;
    await request(app.getHttpServer())
      .get('/api/v1/users/not-a-uuid')
      .auth(accessToken, { type: 'bearer' })
      .expect(400);
    await request(app.getHttpServer())
      .delete('/api/v1/auth/sessions/not-a-uuid')
      .auth(accessToken, { type: 'bearer' })
      .expect(400);
    expect(revoke).not.toHaveBeenCalled();
  });

  it('validates public auth bodies without requiring an access token', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .set('Authorization', 'malformed')
      .send({
        email: 'invalid',
        password: 'short',
        displayName: 'Name',
        role: 'ADMIN',
      })
      .expect(400);
    expect(findByEmailWithPassword).not.toHaveBeenCalled();
  });

  it('lists safe session DTOs and returns 204 for logout', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/auth/sessions')
      .auth(accessToken, { type: 'bearer' })
      .expect(200);
    expect(JSON.stringify(response.body)).not.toContain('refreshTokenHash');
    const logout = await request(app.getHttpServer())
      .post('/api/v1/auth/logout')
      .auth(accessToken, { type: 'bearer' })
      .expect(204);
    expect(logout.text).toBe('');
    expect(revoke).toHaveBeenCalledWith(sessionId, userId, expect.any(Date));
  });
});
