import { registerAs } from '@nestjs/config';

export default registerAs('auth', () => ({
  secret: process.env.JWT_SECRET,
  issuer: process.env.JWT_ISSUER ?? 'vivito',
  audience: process.env.JWT_AUDIENCE ?? 'vivito-api',
  accessTtlSeconds: Number(process.env.JWT_ACCESS_TTL_SECONDS ?? 900),
  refreshTtlSeconds: Number(process.env.REFRESH_TTL_SECONDS ?? 604800),
}));
