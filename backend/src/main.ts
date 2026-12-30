import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { createReporter, TrackingFilter } from './common/error-tracking';
import { AppModule } from './app.module';
import { configureApp } from './app.setup';

async function bootstrap() {
  const app = configureApp(
    await NestFactory.create<NestExpressApplication>(AppModule),
  );
  const report = createReporter(
    process.env.BETTER_STACK_DSN,
    process.env.NODE_ENV === 'production',
  );
  if (report)
    app.useGlobalFilters(new TrackingFilter(app.getHttpAdapter(), report));
  app.enableShutdownHooks();
  await app.listen(3000, '0.0.0.0');
}
void bootstrap();
