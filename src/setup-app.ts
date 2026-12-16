import {
  BadRequestException,
  PayloadTooLargeException,
  ValidationPipe,
} from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { ErrorDetailDto } from './common/dto/error-response.dto';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import helmet from 'helmet';
import { json, urlencoded } from 'express';
import type { NextFunction, Request, Response } from 'express';

function validationDetails(
  errors: ValidationError[],
  parent = '',
): ErrorDetailDto[] {
  return errors.flatMap((error) => {
    const field = parent ? `${parent}.${error.property}` : error.property;
    return [
      ...Object.values(error.constraints ?? {}).map((message) => ({
        field,
        message,
      })),
      ...validationDetails(error.children ?? [], field),
    ];
  });
}

export function setupApp(
  app: INestApplication,
  corsOrigins: string[] = [],
): void {
  app.use(helmet());
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: false, limit: '100kb' }));
  // Parser errors are not Nest HttpExceptions. Translate only known parser
  // failures, without exposing the original message or the submitted body.
  app.use(
    (error: unknown, _req: Request, _res: Response, next: NextFunction) => {
      const type = (error as { type?: unknown } | null)?.type;
      if (type === 'entity.too.large')
        return next(
          new PayloadTooLargeException('Тело запроса превышает 100 KB'),
        );
      if (type === 'entity.parse.failed')
        return next(new BadRequestException('Некорректное тело запроса'));
      next(error);
    },
  );
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      validationError: { target: false, value: false },
      exceptionFactory: (errors) =>
        new BadRequestException({
          code: 'VALIDATION_ERROR',
          message: 'Некорректные параметры запроса',
          details: validationDetails(errors),
        }),
    }),
  );
  app.useGlobalFilters(new ApiExceptionFilter());
  if (corsOrigins.length) app.enableCors({ origin: corsOrigins });
  app.enableShutdownHooks();
}
