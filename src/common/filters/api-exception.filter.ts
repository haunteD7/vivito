import { Catch, HttpException, HttpStatus, Logger } from '@nestjs/common';
import type { ArgumentsHost, ExceptionFilter } from '@nestjs/common';
import type { Response } from 'express';
import type { ErrorResponseDto } from '../dto/error-response.dto';

const codes: Record<number, string> = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  413: 'PAYLOAD_TOO_LARGE',
  429: 'TOO_MANY_REQUESTS',
  503: 'SERVICE_UNAVAILABLE',
};

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(ApiExceptionFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    if (response.headersSent) return;
    const status =
      exception instanceof HttpException
        ? exception.getStatus()
        : HttpStatus.INTERNAL_SERVER_ERROR;
    let body: ErrorResponseDto = {
      statusCode: status,
      code: codes[status] ?? 'HTTP_ERROR',
      message: 'Ошибка запроса',
    };
    if (status >= 500) {
      // Never log exception messages, request bodies or URLs: they may contain secrets.
      this.logger.error(`Request failed with status ${status}`);
      body = {
        statusCode: status,
        code: status === 503 ? 'SERVICE_UNAVAILABLE' : 'INTERNAL_ERROR',
        message:
          status === 503
            ? 'Сервис временно недоступен'
            : 'Внутренняя ошибка сервера',
      };
    } else if (exception instanceof HttpException) {
      const payload: unknown = exception.getResponse();
      if (typeof payload === 'string') body.message = payload;
      else if (payload && typeof payload === 'object') {
        const data = payload as Partial<ErrorResponseDto>;
        if (typeof data.message === 'string') body.message = data.message;
        if (data.code === 'VALIDATION_ERROR' && Array.isArray(data.details)) {
          body.code = data.code;
          body.details = data.details;
        }
      }
    }
    response.status(status).json(body);
  }
}
