import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { ThrottlerGuard } from '@nestjs/throttler';
import { PostgreSqlContainer } from '@testcontainers/postgresql';
import type { StartedPostgreSqlContainer } from '@testcontainers/postgresql';
import { DataSource } from 'typeorm';
import request from 'supertest';
import { setupApp } from '../../src/setup-app';
import { createApiDocument, setupSwagger } from '../../src/setup-swagger';
import { databaseOptions } from '../../src/database/data-source';
import { User } from '../../src/modules/users/entities/user.entity';
import { UserRole } from '../../src/modules/users/entities/user-role.enum';
import { AuthSession } from '../../src/modules/auth/entities/auth-session.entity';
import type { AuthResponseDto } from '../../src/modules/auth/dto/auth-response.dto';

// This suite creates its own disposable database; no developer DATABASE_URL is used.
describe('Vivito REST API with PostgreSQL', () => {
  let app: INestApplication<Server>;
  let container: StartedPostgreSqlContainer | undefined;
  let db: DataSource;
  let owner: AuthResponseDto;
  let other: AuthResponseDto;
  let admin: AuthResponseDto;
  let categoryId: string;
  let listingId: string;
  const password = 'correct-password-12345';
  const env = { ...process.env };
  const auth = (account: AuthResponseDto) => `Bearer ${account.accessToken}`;
  const api = () => request(app.getHttpServer());
  async function register(prefix: string) {
    const res = await api()
      .post('/api/v1/auth/register')
      .send({
        email: `${prefix.replace(/\s/g, '-').toLowerCase()}-${randomUUID()}@example.test`,
        password,
        displayName: prefix,
      })
      .expect(201);
    return res.body as AuthResponseDto;
  }
  async function draft(account = owner, priceMinor = 100) {
    const res = await api()
      .post('/api/v1/listings')
      .set('Authorization', auth(account))
      .send({
        title: 'Городской велосипед',
        description: 'Исправный велосипед, один сезон',
        city: 'Москва',
        priceMinor,
        categoryId,
      })
      .expect(201);
    return (res.body as { id: string }).id;
  }
  const status = (id: string, next: string, account = owner) =>
    api()
      .patch(`/api/v1/listings/${id}/status`)
      .set('Authorization', auth(account))
      .send({ status: next });

  beforeAll(async () => {
    container = await new PostgreSqlContainer('postgres:18.4-bookworm')
      .withDatabase('vivito_e2e_test')
      .start();
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = container.getConnectionUri();
    process.env.JWT_SECRET = 'e2e-only-secret-at-least-32-characters-long';
    db = await new DataSource(
      databaseOptions(container.getConnectionUri()),
    ).initialize();
    await db.runMigrations();
    const { AppModule } = await import('../../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue(db)
      // Test business failures independently of per-IP request budgets.
      .overrideGuard(ThrottlerGuard)
      .useValue({ canActivate: () => true })
      .compile();
    app = module.createNestApplication();
    app.useLogger(false);
    setupApp(app);
    setupSwagger(app);
    await app.init();
    owner = await register('Owner');
    other = await register('Other');
    admin = await register('Admin');
    await db
      .getRepository(User)
      .update(admin.user.id, { role: UserRole.ADMIN });
  }, 120_000);
  afterAll(async () => {
    try {
      await app?.close();
      if (db?.isInitialized) await db.destroy();
    } finally {
      await container?.stop();
      process.env = env;
    }
  });

  it('authenticates and rejects duplicate, injected or invalid registrations', async () => {
    await api()
      .post('/api/v1/auth/register')
      .send({
        email: owner.user.email.toUpperCase(),
        password,
        displayName: 'Duplicate',
      })
      .expect(409);
    await api()
      .post('/api/v1/auth/register')
      .send({ email: 'bad', password: 'short', displayName: 'X' })
      .expect(400);
    await api()
      .post('/api/v1/auth/register')
      .send({
        email: 'inject@example.test',
        password,
        displayName: 'Injected',
        role: 'ADMIN',
      })
      .expect(400);
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email: owner.user.email.toUpperCase(), password })
      .expect(200);
    expect(login.body).toHaveProperty('accessToken');
    const bad = await api()
      .post('/api/v1/auth/login')
      .send({ email: owner.user.email, password: 'incorrect-password' })
      .expect(401);
    const absent = await api()
      .post('/api/v1/auth/login')
      .send({ email: 'absent@example.test', password: 'incorrect-password' })
      .expect(401);
    expect(bad.body).toEqual(absent.body);
    expect(JSON.stringify(login.body)).not.toMatch(
      /passwordHash|refreshTokenHash/,
    );
  });
  it('requires valid authentication and reads the current role from DB', async () => {
    await api().get('/api/v1/users/me').expect(401);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', 'Bearer corrupt')
      .expect(401);
    await api()
      .get('/api/v1/users')
      .set('Authorization', auth(owner))
      .expect(403);
    const res = await api()
      .get('/api/v1/users?limit=2')
      .set('Authorization', auth(admin))
      .expect(200);
    expect(res.body).toMatchObject({ meta: { limit: 2, total: 3 } });
    await api()
      .get(`/api/v1/users/${owner.user.id}`)
      .set('Authorization', auth(admin))
      .expect(200);
    await api()
      .get(`/api/v1/users/${randomUUID()}`)
      .set('Authorization', auth(admin))
      .expect(404);
  });
  it('updates only safe profile fields', async () => {
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(owner))
      .expect(200);
    await api()
      .patch('/api/v1/users/me')
      .set('Authorization', auth(owner))
      .send({ displayName: ' Updated owner ' })
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveProperty('displayName', 'Updated owner');
      });
    for (const body of [
      { role: 'ADMIN' },
      { passwordHash: 'injected' },
      {},
      { displayName: null },
    ]) {
      await api()
        .patch('/api/v1/users/me')
        .set('Authorization', auth(owner))
        .send(body)
        .expect(400);
    }
  });
  it('provides public categories and restricts mutations to ADMIN', async () => {
    await api().get('/api/v1/categories').expect(200).expect([]);
    const body = { name: 'Транспорт', slug: 'transport' };
    await api().post('/api/v1/categories').send(body).expect(401);
    await api()
      .post('/api/v1/categories')
      .set('Authorization', auth(owner))
      .send(body)
      .expect(403);
    const res = await api()
      .post('/api/v1/categories')
      .set('Authorization', auth(admin))
      .send(body)
      .expect(201);
    categoryId = (res.body as { id: string }).id;
    await api().get(`/api/v1/categories/${categoryId}`).expect(200);
    await api()
      .patch(`/api/v1/categories/${categoryId}`)
      .set('Authorization', auth(admin))
      .send({ name: 'Велосипеды' })
      .expect(200);
    await api()
      .post('/api/v1/categories')
      .set('Authorization', auth(admin))
      .send(body)
      .expect(409);
    await api()
      .patch(`/api/v1/categories/${categoryId}`)
      .set('Authorization', auth(admin))
      .send({})
      .expect(400);
    await api().get('/api/v1/categories/not-uuid').expect(400);
    await api().get(`/api/v1/categories/${randomUUID()}`).expect(404);
  });
  it('creates only owned drafts and hides them from guests and other users', async () => {
    listingId = await draft();
    for (const account of [undefined, other]) {
      const req = api().get(`/api/v1/listings/${listingId}`);
      if (account) req.set('Authorization', auth(account));
      await req.expect(404);
    }
    await api()
      .get(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(owner))
      .expect(200);
    await api()
      .get(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(admin))
      .expect(200);
    await api()
      .get('/api/v1/listings/mine')
      .set('Authorization', auth(owner))
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({ meta: { total: 1 } });
      });
    await api()
      .get('/api/v1/listings')
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveProperty('items', []);
      });
    await api()
      .get(`/api/v1/listings/${listingId}`)
      .set('Authorization', 'Basic bad')
      .expect(401);
    await api()
      .patch(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(other))
      .send({ title: 'Other title' })
      .expect(404);
    await api()
      .post('/api/v1/listings')
      .set('Authorization', auth(owner))
      .send({ sellerId: other.user.id })
      .expect(400);
  });
  it('enforces transition rules, category references and publication metadata', async () => {
    await status(listingId, 'CLOSED').expect(409);
    const first = await status(listingId, 'PUBLISHED').expect(200);
    await status(listingId, 'PUBLISHED').expect(200);
    const res = await api().get(`/api/v1/listings/${listingId}`).expect(200);
    expect(JSON.stringify(res.body)).not.toContain(owner.user.email);
    expect(res.body).toHaveProperty('publishedAt');
    await api()
      .patch(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(other))
      .send({ title: 'Cannot edit' })
      .expect(403);
    await status(listingId, 'CLOSED', other).expect(403);
    await api()
      .delete(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(other))
      .expect(403);
    await api()
      .patch(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(owner))
      .send({ priceMinor: 0 })
      .expect(200);
    await api()
      .patch(`/api/v1/listings/${listingId}`)
      .set('Authorization', auth(owner))
      .send({ categoryId: randomUUID() })
      .expect(404);
    await api()
      .delete(`/api/v1/categories/${categoryId}`)
      .set('Authorization', auth(admin))
      .expect(409);
    await status(listingId, 'CLOSED').expect(200);
    await api().get(`/api/v1/listings/${listingId}`).expect(404);
    const reopened = await status(listingId, 'PUBLISHED').expect(200);
    expect((reopened.body as { publishedAt: string }).publishedAt).toBe(
      (first.body as { publishedAt: string }).publishedAt,
    );
    await status(listingId, 'DRAFT').expect(409);
  });
  it('filters catalog, validates query ranges and keeps pagination stable', async () => {
    for (const price of [100, 200]) {
      const id = await draft(owner, price);
      await status(id, 'PUBLISHED').expect(200);
    }
    const url = `/api/v1/listings?categoryId=${categoryId}&city=${encodeURIComponent('москва')}&search=${encodeURIComponent('велосипед')}&sort=priceAsc&minPriceMinor=0&maxPriceMinor=200&limit=2`;
    const res = await api().get(url).expect(200);
    expect(res.body).toMatchObject({ meta: { total: 3, totalPages: 2 } });
    expect(
      (res.body as { items: { priceMinor: number }[] }).items.map(
        (item) => item.priceMinor,
      ),
    ).toEqual([0, 100]);
    const again = await api().get(url).expect(200);
    expect(again.body).toEqual(res.body);
    await api()
      .get('/api/v1/listings?sort=priceDesc&limit=1')
      .expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({ items: [{ priceMinor: 200 }] });
      });
    for (const query of [
      'minPriceMinor=2&maxPriceMinor=1',
      'limit=101',
      'page=0',
      'sort=injected',
      'sellerId=injected',
    ])
      await api().get(`/api/v1/listings?${query}`).expect(400);
    await api()
      .get('/api/v1/listings?search=absent')
      .expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({ items: [], meta: { total: 0 } });
      });
  });
  it('manages idempotent isolated favorites without revealing closed listings', async () => {
    const url = `/api/v1/favorites/${listingId}`;
    await api().put(url).set('Authorization', auth(owner)).expect(409);
    await api()
      .put(`/api/v1/favorites/${randomUUID()}`)
      .set('Authorization', auth(other))
      .expect(404);
    const concurrent = await Promise.all(
      [1, 2].map(() => api().put(url).set('Authorization', auth(other))),
    );
    expect(concurrent.map((res) => res.status)).toEqual([204, 204]);
    await api()
      .get('/api/v1/favorites')
      .set('Authorization', auth(other))
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({
          items: [{ listingId, available: true }],
          meta: { total: 1 },
        });
      });
    await api()
      .get('/api/v1/favorites')
      .set('Authorization', auth(owner))
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveProperty('items', []);
      });
    await status(listingId, 'CLOSED').expect(200);
    await api()
      .get('/api/v1/favorites')
      .set('Authorization', auth(other))
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveProperty('items', [
          { listingId, available: false },
        ]);
      });
    await api().put(url).set('Authorization', auth(other)).expect(404);
    await api().delete(url).set('Authorization', auth(other)).expect(204);
    await api().delete(url).set('Authorization', auth(other)).expect(204);
    await status(listingId, 'PUBLISHED').expect(200);
  });
  it('allows admin moderation and cascades favorites on listing deletion', async () => {
    const id = await draft();
    await status(id, 'PUBLISHED').expect(200);
    await api()
      .put(`/api/v1/favorites/${id}`)
      .set('Authorization', auth(other))
      .expect(204);
    await api()
      .get('/api/v1/admin/listings?status=PUBLISHED')
      .set('Authorization', auth(owner))
      .expect(403);
    await api()
      .get('/api/v1/admin/listings?status=PUBLISHED')
      .set('Authorization', auth(admin))
      .expect(200);
    await api()
      .get('/api/v1/admin/listings?status=INVALID')
      .set('Authorization', auth(admin))
      .expect(400);
    await api()
      .patch(`/api/v1/listings/${id}`)
      .set('Authorization', auth(admin))
      .send({ title: 'Moderated title' })
      .expect(200);
    await status(id, 'CLOSED', admin).expect(200);
    await api()
      .delete(`/api/v1/listings/${id}`)
      .set('Authorization', auth(admin))
      .expect(204);
    await api()
      .get('/api/v1/favorites')
      .set('Authorization', auth(other))
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveProperty('items', []);
      });
  });
  it('rotates refresh atomically and revokes access immediately on logout', async () => {
    const account = await register('Sessions');
    const sessions = await api()
      .get('/api/v1/auth/sessions')
      .set('Authorization', auth(account))
      .expect(200);
    const serialized = JSON.stringify(sessions.body);
    expect(serialized).not.toMatch(/refreshTokenHash|refreshToken/);
    const ownSessions = sessions.body as { id: string }[];
    const sid = ownSessions[0]!.id;
    await api()
      .delete(`/api/v1/auth/sessions/${sid}`)
      .set('Authorization', auth(other))
      .expect(404);
    const before = await db
      .getRepository(AuthSession)
      .findOneByOrFail({ id: sid });
    const refreshes = await Promise.all(
      [1, 2].map(() =>
        api()
          .post('/api/v1/auth/refresh')
          .send({ refreshToken: account.refreshToken }),
      ),
    );
    expect(refreshes.map((res) => res.status).sort()).toEqual([200, 401]);
    const rotated = refreshes.find((res) => res.status === 200)!
      .body as AuthResponseDto;
    expect(
      (await db.getRepository(AuthSession).findOneByOrFail({ id: sid }))
        .expiresAt,
    ).toEqual(before.expiresAt);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: account.refreshToken })
      .expect(401);
    await api()
      .post('/api/v1/auth/logout')
      .set('Authorization', auth(rotated))
      .expect(204);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(account))
      .expect(401);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(rotated))
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: rotated.refreshToken })
      .expect(401);
  });
  it('revokes just one session and rejects expired sessions', async () => {
    const account = await register('Multiple');
    const login = await api()
      .post('/api/v1/auth/login')
      .send({ email: account.user.email, password })
      .expect(200);
    const second = login.body as AuthResponseDto;
    const list = await api()
      .get('/api/v1/auth/sessions')
      .set('Authorization', auth(account))
      .expect(200);
    expect(list.body).toHaveLength(2);
    const sessions = await db
      .getRepository(AuthSession)
      .findBy({ userId: account.user.id });
    // The first registration created the oldest session.
    sessions.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    await api()
      .delete(`/api/v1/auth/sessions/${sessions[0]!.id}`)
      .set('Authorization', auth(second))
      .expect(204);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(account))
      .expect(401);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(second))
      .expect(200);
    await db
      .getRepository(AuthSession)
      .update(sessions[1]!.id, { expiresAt: new Date(0) });
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(second))
      .expect(401);
    await api()
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: second.refreshToken })
      .expect(401);
  });
  it('deletes accounts transactionally and protects the last administrator', async () => {
    const account = await register('Delete');
    const id = await draft(account);
    await status(id, 'PUBLISHED', account).expect(200);
    await api()
      .put(`/api/v1/favorites/${id}`)
      .set('Authorization', auth(other))
      .expect(204);
    await api()
      .delete('/api/v1/users/me')
      .set('Authorization', auth(account))
      .send({ password: 'wrong-password-123' })
      .expect(401);
    await api()
      .delete('/api/v1/users/me')
      .set('Authorization', auth(account))
      .send({ password })
      .expect(204);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(account))
      .expect(401);
    await api().get(`/api/v1/listings/${id}`).expect(404);
    await api()
      .delete('/api/v1/users/me')
      .set('Authorization', auth(admin))
      .send({ password })
      .expect(409);
    const extraAdmin = await register('Extra admin');
    await db
      .getRepository(User)
      .update(extraAdmin.user.id, { role: UserRole.ADMIN });
    await api()
      .delete('/api/v1/users/me')
      .set('Authorization', auth(extraAdmin))
      .send({ password })
      .expect(204);
    await api()
      .get('/api/v1/users/me')
      .set('Authorization', auth(admin))
      .expect(200);
  });
  it('generates OpenAPI schemas for the complete API and serves Swagger', async () => {
    const document = createApiDocument(app);
    for (const path of [
      '/auth/register',
      '/auth/login',
      '/auth/refresh',
      '/auth/logout',
      '/auth/sessions',
      '/auth/sessions/{id}',
      '/users/me',
      '/users',
      '/users/{id}',
      '/categories',
      '/categories/{id}',
      '/listings',
      '/listings/mine',
      '/listings/{id}',
      '/listings/{id}/status',
      '/admin/listings',
      '/favorites',
      '/favorites/{listingId}',
      '/health',
    ]) {
      expect(document.paths).toHaveProperty(`/api/v1${path}`);
    }
    expect(document.components?.schemas?.RegisterDto).toMatchObject({
      required: ['email', 'password', 'displayName'],
    });
    expect(document.components?.schemas?.ListingResponseDto).toMatchObject({
      properties: {
        priceMinor: { type: 'number' },
      },
    });
    expect(document.components?.schemas?.ErrorResponseDto).toHaveProperty(
      'properties',
    );
    expect(JSON.stringify(document)).not.toMatch(
      /passwordHash|refreshTokenHash/,
    );
    await api()
      .get('/api/docs-json')
      .expect(200)
      .expect((res) => {
        expect(res.body).toHaveProperty('openapi');
      });
    await api().get('/api/docs/').expect(200);
  });
  it('deletes unused categories and exposes sanitized readiness', async () => {
    const res = await api()
      .post('/api/v1/categories')
      .set('Authorization', auth(admin))
      .send({ name: 'Unused', slug: 'unused' })
      .expect(201);
    const id = (res.body as { id: string }).id;
    await api()
      .delete(`/api/v1/categories/${id}`)
      .set('Authorization', auth(admin))
      .expect(204);
    await api()
      .delete(`/api/v1/categories/${id}`)
      .set('Authorization', auth(admin))
      .expect(404);
    await api().get('/api/v1/health').expect(200).expect({ status: 'ok' });
    const spy = jest
      .spyOn(db, 'query')
      .mockRejectedValueOnce(new Error('private-db-password'));
    try {
      await api().get('/api/v1/health').expect(503).expect({
        statusCode: 503,
        code: 'SERVICE_UNAVAILABLE',
        message: 'Сервис временно недоступен',
      });
    } finally {
      spy.mockRestore();
    }
  });
});
