import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

export function createApiDocument(app: INestApplication) {
  return SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Vivito REST API')
      .setVersion('1.0')
      .setDescription(
        'Учебный сервис объявлений. Bearer access-токен содержит sub и sid; отзыв сессии действует немедленно. Публичная регистрация создаёт USER. ADMIN управляет категориями, просматривает пользователей и управляет любыми объявлениями. Черновики и закрытые объявления видны только владельцу и ADMIN; для остальных — 404. Refresh передаётся только в JSON-теле. Списки используют page/limit. PATCH принимает хотя бы одно допустимое поле. Цена в копейках RUB. Swagger отключён в production.',
      )
      .addBearerAuth()
      .build(),
  );
}

export function setupSwagger(app: INestApplication) {
  SwaggerModule.setup('api/docs', app, createApiDocument(app), {
    jsonDocumentUrl: '/api/docs-json',
    swaggerOptions: { persistAuthorization: false },
  });
}
