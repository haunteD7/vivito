import 'reflect-metadata';
import {
  Body,
  Controller,
  Get,
  Module,
  Patch,
  Post,
  Query,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Server } from 'node:http';
import request from 'supertest';
import { setupApp } from '../../src/setup-app';
import { RegisterDto } from '../../src/modules/auth/dto/register.dto';
import { UpdateListingDto } from '../../src/modules/listings/dto/update-listing.dto';
import { CatalogQueryDto } from '../../src/modules/listings/dto/catalog-query.dto';

// Test-only routes exercise the same global pipeline without opening unsecured
// business endpoints or pretending that persistence/authentication already exist.
@Controller('probe')
class ProbeController {
  @Post() register(@Body() dto: RegisterDto) {
    return { email: dto.email, displayName: dto.displayName };
  }
  @Patch() patch(@Body() dto: UpdateListingDto) {
    return dto;
  }
  @Get() query(@Query() dto: CatalogQueryDto) {
    return dto;
  }
  @Get('error') error() {
    throw new Error('database-credentials-must-not-leak');
  }
}
@Module({ controllers: [ProbeController] })
class ProbeModule {}

describe('shared application setup (HTTP scaffold, no database)', () => {
  let app: INestApplication<Server>;
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      imports: [ProbeModule],
    }).compile();
    app = module.createNestApplication();
    app.useLogger(false);
    setupApp(app, ['https://client.example']);
    await app.init();
  });
  afterAll(async () => {
    await app?.close();
  });

  it('applies the API prefix', async () => {
    await request(app.getHttpServer()).get('/probe').expect(404);
    await request(app.getHttpServer())
      .get('/api/v1/probe')
      .expect(200)
      .expect({ page: 1, limit: 20, sort: 'newest' });
  });
  it('transforms DTOs through the real HTTP pipeline', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/probe')
      .send({
        email: ' USER@Example.com ',
        password: 'password12345',
        displayName: ' Имя ',
      })
      .expect(201)
      .expect({ email: 'user@example.com', displayName: 'Имя' });
  });
  it('rejects role injection with structured validation errors', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/v1/probe')
      .send({
        email: 'user@example.com',
        password: 'password12345',
        displayName: 'Имя',
        role: 'ADMIN',
      })
      .expect(400);
    expect(response.body).toMatchObject({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      details: [{ field: 'role' }],
    });
    expect(JSON.stringify(response.body)).not.toContain('password12345');
  });
  it('rejects empty PATCH and null, accepts zero price', async () => {
    await request(app.getHttpServer())
      .patch('/api/v1/probe')
      .send({})
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/v1/probe')
      .send({ priceMinor: null })
      .expect(400);
    await request(app.getHttpServer())
      .patch('/api/v1/probe')
      .send({ priceMinor: 0 })
      .expect(200)
      .expect({ priceMinor: 0 });
  });
  it('validates query parameters including unknown fields and ranges', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/probe?page=2&limit=5')
      .expect(200)
      .expect({ page: 2, limit: 5, sort: 'newest' });
    for (const query of [
      'page=',
      'page=0',
      'page=1e2',
      'page=1&page=2',
      'minPriceMinor=5&maxPriceMinor=1',
      'sellerId=injected',
    ]) {
      await request(app.getHttpServer())
        .get(`/api/v1/probe?${query}`)
        .expect(400);
    }
  });
  it('returns sanitized JSON errors', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/probe/error')
      .expect(500)
      .expect({
        statusCode: 500,
        code: 'INTERNAL_ERROR',
        message: 'Внутренняя ошибка сервера',
      });
    const response = await request(app.getHttpServer())
      .get('/api/v1/absent')
      .expect(404);
    expect(response.body).toMatchObject({ statusCode: 404, code: 'NOT_FOUND' });
  });
  it('uses an exact CORS allowlist', async () => {
    const allowed = await request(app.getHttpServer())
      .get('/api/v1/probe')
      .set('Origin', 'https://client.example')
      .expect(200);
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'https://client.example',
    );
    const denied = await request(app.getHttpServer())
      .get('/api/v1/probe')
      .set('Origin', 'https://other.example')
      .expect(200);
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });
});
