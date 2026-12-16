import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { json, urlencoded } from 'express';
import { AppModule } from './app.module';
import { setupApp } from './setup-app';
import { setupSwagger } from './setup-swagger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bodyParser: false });
  app.use(json({ limit: '100kb' }));
  app.use(urlencoded({ extended: false, limit: '100kb' }));
  const config = app.get(ConfigService);
  setupApp(app, config.getOrThrow<string[]>('app.corsOrigins'));
  if (config.get<string>('app.environment') !== 'production') setupSwagger(app);
  await app.listen(config.getOrThrow<number>('app.port'), '0.0.0.0');
}

void bootstrap().catch(() => {
  Logger.error(
    'Application startup failed; check configuration and dependencies',
    'Bootstrap',
  );
  process.exitCode = 1;
});
