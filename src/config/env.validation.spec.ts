import { parseCorsOrigins, validateEnvironment } from './env.validation';

const valid = {
  DATABASE_URL: 'postgresql://user:password@localhost:5432/vivito_test',
  JWT_SECRET: 'a'.repeat(32),
};

describe('environment validation', () => {
  it('uses typed defaults', () => {
    expect(validateEnvironment(valid)).toMatchObject({
      PORT: 3000,
      NODE_ENV: 'development',
      JWT_ACCESS_TTL_SECONDS: 900,
      REFRESH_TTL_SECONDS: 604800,
    });
  });
  it('converts valid numeric values', () => {
    expect(
      validateEnvironment({
        ...valid,
        PORT: '4321',
        JWT_ACCESS_TTL_SECONDS: '120',
        REFRESH_TTL_SECONDS: '3600',
      }),
    ).toMatchObject({
      PORT: 4321,
      JWT_ACCESS_TTL_SECONDS: 120,
      REFRESH_TTL_SECONDS: 3600,
    });
  });
  it.each([
    ['PORT', ''],
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '3e3'],
    ['PORT', '3.5'],
    ['NODE_ENV', 'staging'],
    ['DATABASE_URL', 'sqlite://database'],
    ['DATABASE_URL', 'postgresql://localhost'],
    ['DATABASE_URL', 'secret-not-a-url'],
    ['JWT_SECRET', 'short'],
    ['JWT_SECRET', ' '.repeat(32)],
    ['JWT_ISSUER', ' '],
    ['JWT_AUDIENCE', ''],
    ['JWT_ACCESS_TTL_SECONDS', '-1'],
    ['REFRESH_TTL_SECONDS', '0'],
    ['CORS_ORIGINS', '*'],
    ['CORS_ORIGINS', 'https://example.com/path'],
    ['CORS_ORIGINS', 'https://user:password@example.com'],
  ])('rejects invalid %s', (key, value) => {
    expect(() => validateEnvironment({ ...valid, [key]: value })).toThrow();
  });
  it('rejects missing secrets without disclosing their values', () => {
    expect(() => validateEnvironment({})).toThrow('DATABASE_URL, JWT_SECRET');
    expect(() =>
      validateEnvironment({ ...valid, DATABASE_URL: 'private-db-credential' }),
    ).not.toThrow('private-db-credential');
  });
  it('rejects the example production secret', () => {
    expect(() =>
      validateEnvironment({
        ...valid,
        NODE_ENV: 'production',
        JWT_SECRET: 'replace-this-with-a-random-secret-at-least-32-characters',
      }),
    ).toThrow('Replace the example');
  });
  it('parses only exact origins', () => {
    expect(parseCorsOrigins('')).toEqual([]);
    expect(
      parseCorsOrigins('https://example.com, http://localhost:3000'),
    ).toEqual(['https://example.com', 'http://localhost:3000']);
  });
});
