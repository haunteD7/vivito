import { applyDecorators } from '@nestjs/common';
import { ApiExtraModels, ApiResponse, getSchemaPath } from '@nestjs/swagger';
import type { Type } from '@nestjs/common';
import { ErrorResponseDto } from './dto/error-response.dto';

export function ApiErrors(...statuses: number[]) {
  return applyDecorators(
    ApiExtraModels(ErrorResponseDto),
    ...statuses.map((status) =>
      ApiResponse({
        status,
        description: (
          {
            400: 'Некорректные параметры',
            401: 'Нет действующей сессии',
            403: 'Недостаточно прав',
            404: 'Ресурс отсутствует или скрыт',
            409: 'Конфликт правил или уникальности',
            429: 'Превышен лимит запросов',
            503: 'Сервис временно недоступен',
          } as Record<number, string>
        )[status],
        schema: { $ref: getSchemaPath(ErrorResponseDto) },
      }),
    ),
  );
}

export function ApiPageResponse(model: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiResponse({
      status: 200,
      schema: {
        type: 'object',
        required: ['items', 'meta'],
        properties: {
          items: { type: 'array', items: { $ref: getSchemaPath(model) } },
          meta: {
            type: 'object',
            required: ['page', 'limit', 'total', 'totalPages'],
            properties: {
              page: { type: 'integer', minimum: 1 },
              limit: { type: 'integer', minimum: 1, maximum: 100 },
              total: { type: 'integer', minimum: 0 },
              totalPages: { type: 'integer', minimum: 0 },
            },
          },
        },
      },
    }),
  );
}
