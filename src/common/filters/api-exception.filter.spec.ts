import {
  BadRequestException,
  HttpException,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ArgumentsHost } from '@nestjs/common';
import { ApiExceptionFilter } from './api-exception.filter';

describe('ApiExceptionFilter', () => {
  const json = jest.fn();
  const status = jest.fn().mockReturnValue({ json });
  const response = { status, json, headersSent: false };
  const host = {
    switchToHttp: () => ({ getResponse: () => response }),
  } as ArgumentsHost;
  const filter = new ApiExceptionFilter();

  beforeEach(() => {
    jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    response.headersSent = false;
  });

  it('maps known HTTP errors', () => {
    filter.catch(new NotFoundException('Не найдено'), host);
    expect(status).toHaveBeenCalledWith(404);
    expect(json).toHaveBeenCalledWith({
      statusCode: 404,
      code: 'NOT_FOUND',
      message: 'Не найдено',
    });
  });
  it('keeps validation details', () => {
    const details = [{ field: 'title', message: 'Required' }];
    filter.catch(
      new BadRequestException({
        code: 'VALIDATION_ERROR',
        message: 'Invalid input',
        details,
      }),
      host,
    );
    expect(json).toHaveBeenCalledWith({
      statusCode: 400,
      code: 'VALIDATION_ERROR',
      message: 'Invalid input',
      details,
    });
  });
  it.each([
    new Error('database-password'),
    new HttpException('secret-stack', 500),
  ])('hides internal errors and secrets in logs', (error) => {
    filter.catch(error, host);
    expect(json).toHaveBeenCalledWith({
      statusCode: 500,
      code: 'INTERNAL_ERROR',
      message: 'Внутренняя ошибка сервера',
    });
    expect(jest.mocked(Logger.prototype).error.mock.calls).toEqual([
      ['Request failed with status 500'],
    ]);
  });
  it('hides readiness error details', () => {
    filter.catch(new ServiceUnavailableException('postgresql://secret'), host);
    expect(json).toHaveBeenCalledWith({
      statusCode: 503,
      code: 'SERVICE_UNAVAILABLE',
      message: 'Сервис временно недоступен',
    });
  });
  it('handles string exceptions and unknown status codes', () => {
    filter.catch(new HttpException('Teapot', 418), host);
    expect(json).toHaveBeenCalledWith({
      statusCode: 418,
      code: 'HTTP_ERROR',
      message: 'Teapot',
    });
  });
  it('does not write after headers were sent', () => {
    response.headersSent = true;
    filter.catch(new Error('failure'), host);
    expect(status).not.toHaveBeenCalled();
  });
});
