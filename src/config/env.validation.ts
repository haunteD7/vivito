import { plainToInstance } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsString,
  Max,
  Min,
  MinLength,
  validateSync,
} from 'class-validator';

export class Environment {
  @IsIn(['development', 'test', 'production'])
  NODE_ENV: 'development' | 'test' | 'production' = 'development';

  @IsInt()
  @Min(1)
  @Max(65535)
  PORT = 3000;

  @IsString()
  @IsNotEmpty()
  DATABASE_URL!: string;

  @IsString()
  @MinLength(32)
  JWT_SECRET!: string;

  @IsString()
  @IsNotEmpty()
  JWT_ISSUER = 'vivito';

  @IsString()
  @IsNotEmpty()
  JWT_AUDIENCE = 'vivito-api';

  @IsInt()
  @Min(1)
  @Max(86400)
  JWT_ACCESS_TTL_SECONDS = 900;

  @IsInt()
  @Min(1)
  @Max(31536000)
  REFRESH_TTL_SECONDS = 604800;

  @IsString()
  CORS_ORIGINS = '';
}

export function parseCorsOrigins(value: string): string[] {
  if (!value.trim()) return [];
  return value.split(',').map((entry) => {
    const origin = entry.trim();
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      throw new Error('CORS_ORIGINS must contain exact HTTP(S) origins');
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== origin ||
      url.hostname.includes('*')
    ) {
      throw new Error('CORS_ORIGINS must contain exact HTTP(S) origins');
    }
    return origin;
  });
}

export function validateEnvironment(
  input: Record<string, unknown>,
): Environment {
  const values = { ...input };
  for (const key of ['PORT', 'JWT_ACCESS_TTL_SECONDS', 'REFRESH_TTL_SECONDS']) {
    if (typeof values[key] === 'string') {
      values[key] = /^\d+$/.test(values[key])
        ? Number(values[key])
        : Number.NaN;
    }
  }
  const env = plainToInstance(Environment, values, {
    enableImplicitConversion: false,
  });
  const errors = validateSync(env, {
    validationError: { target: false, value: false },
  });
  if (errors.length) {
    throw new Error(
      `Invalid environment variables: ${errors.map((error) => error.property).join(', ')}`,
    );
  }
  try {
    const url = new URL(env.DATABASE_URL);
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.hostname ||
      url.pathname.length < 2
    )
      throw new Error();
  } catch {
    throw new Error(
      'DATABASE_URL must be a PostgreSQL URL with a database name',
    );
  }
  if (!env.JWT_SECRET.trim() || env.JWT_SECRET.trim().length < 32)
    throw new Error('JWT_SECRET must have at least 32 non-padding characters');
  if (!env.JWT_ISSUER.trim() || !env.JWT_AUDIENCE.trim())
    throw new Error('JWT_ISSUER and JWT_AUDIENCE must not be blank');
  if (
    env.NODE_ENV === 'production' &&
    env.JWT_SECRET ===
      'replace-this-with-a-random-secret-at-least-32-characters'
  ) {
    throw new Error('Replace the example JWT_SECRET before production');
  }
  parseCorsOrigins(env.CORS_ORIGINS);
  return env;
}
