import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';

describe('AppModule scaffold', () => {
  const previous = { ...process.env };

  afterEach(() => {
    process.env = { ...previous };
  });

  it('compiles all feature modules without a database connection', async () => {
    process.env.NODE_ENV = 'test';
    process.env.DATABASE_URL =
      'postgresql://test:test@localhost:5432/vivito_test';
    process.env.JWT_SECRET = 'test-secret-with-at-least-32-characters';
    process.env.PORT = '3456';
    const { AppModule } = await import('./app.module');
    const module = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(DataSource)
      .useValue({})
      .compile();
    try {
      const config = module.get(ConfigService);
      expect(config.get<number>('app.port')).toBe(3456);
      expect(config.get<boolean>('database.synchronize')).toBe(false);
      expect(config.get<string>('auth.secret')).toBe(process.env.JWT_SECRET);
    } finally {
      await module.close();
    }
  });
});
