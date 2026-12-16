import { BadRequestException, ValidationPipe } from '@nestjs/common';
import type { INestApplication } from '@nestjs/common';
import type { ValidationError } from 'class-validator';
import type { ErrorDetailDto } from './common/dto/error-response.dto';
import { ApiExceptionFilter } from './common/filters/api-exception.filter';
import helmet from 'helmet';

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
