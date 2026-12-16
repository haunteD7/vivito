import { registerAs } from '@nestjs/config';
import { parseCorsOrigins } from './env.validation';

export default registerAs('app', () => ({
  environment: process.env.NODE_ENV ?? 'development',
  port: Number(process.env.PORT ?? 3000),
  corsOrigins: parseCorsOrigins(process.env.CORS_ORIGINS ?? ''),
}));
