import type { INestApplication } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import type { Server } from 'node:http';
import request from 'supertest';
import { AuthService } from '../../src/modules/auth/auth.service';
import { setupApp } from '../../src/setup-app';

describe('Rate limiting (real global guard and independent budgets)', () => {
  let app: INestApplication<Server>;
  const env = { ...process.env };
  const rejected = jest.fn(() => {
    throw new UnauthorizedException();
  });
  beforeEach(async () => {
    rejected.mockClear();
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/vivito_test';
    process.env.JWT_SECRET = 'rate-limit-only-test-secret-32-characters';
    const { AppModule } = await import('../../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue({ query: () => Promise.resolve([]) })
      .overrideProvider(AuthService)
      .useValue({ login: rejected, register: rejected, refresh: rejected })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    app.useLogger(false);
    await app.init();
  });
  afterEach(async () => {
    await app?.close();
    process.env = { ...env };
  });
  it.each([
    ['login', { email: 'user@example.test', password: 'wrong-password-123' }],
    [
      'register',
      {
        email: 'user@example.test',
        password: 'wrong-password-123',
        displayName: 'Test user',
      },
    ],
    ['refresh', { refreshToken: 'a'.repeat(43) }],
  ])(
    'limits %s to ten requests and ignores spoofed forwarding headers',
    async (route, body) => {
      for (let i = 0; i < 10; i++)
        await request(app.getHttpServer())
          .post(`/api/v1/auth/${route}`)
          .set('X-Forwarded-For', `192.0.2.${i + 1}`)
          .send(body)
          .expect(401);
      const response = await request(app.getHttpServer())
        .post(`/api/v1/auth/${route}`)
        .set('X-Forwarded-For', '198.51.100.99')
        .send(body)
        .expect(429);
      expect(response.body).toMatchObject({
        statusCode: 429,
        code: 'TOO_MANY_REQUESTS',
      });
      expect(Number(response.headers['retry-after'])).toBeGreaterThan(0);
      expect(rejected).toHaveBeenCalledTimes(10);
      // The route's exhausted budget must not consume another route's budget.
      await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    },
  );
  it('limits other routes to 120 requests per minute', async () => {
    for (let i = 0; i < 120; i++)
      await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(429)
      .expect((res) => {
        expect(res.body).toHaveProperty('code', 'TOO_MANY_REQUESTS');
      });
  });
});
