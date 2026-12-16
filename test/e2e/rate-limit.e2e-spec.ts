import type { INestApplication } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { DataSource } from 'typeorm';
import type { Server } from 'node:http';
import request from 'supertest';
import { AuthService } from '../../src/modules/auth/auth.service';
import { setupApp } from '../../src/setup-app';

describe('Authentication rate limiting (real global guard)', () => {
  let app: INestApplication<Server>;
  const env = { ...process.env };
  beforeAll(async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL = 'postgresql://test:test@localhost/vivito_test';
    process.env.JWT_SECRET = 'rate-limit-only-test-secret-32-characters';
    const { AppModule } = await import('../../src/app.module');
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(DataSource)
      .useValue({})
      .overrideProvider(AuthService)
      .useValue({
        login: () => {
          throw new UnauthorizedException();
        },
      })
      .compile();
    app = module.createNestApplication();
    setupApp(app);
    app.useLogger(false);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
    process.env = env;
  });
  it('limits login to ten requests per minute and returns sanitized 429', async () => {
    for (let i = 0; i < 10; i++)
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ email: 'user@example.test', password: 'wrong-password-123' })
        .expect(401);
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email: 'user@example.test', password: 'wrong-password-123' })
      .expect(429);
    expect(response.body).toMatchObject({
      statusCode: 429,
      code: 'TOO_MANY_REQUESTS',
    });
    expect(response.headers).toHaveProperty('retry-after');
  });
});
