import * as dotenv from 'dotenv';
import * as path from 'path';

// Local development convenience only. Production secrets must come from the
// deployment environment (Coolify/Docker), never a file bundled with the app.
if (process.env.NODE_ENV !== 'production') {
  dotenv.config({ path: path.resolve(process.cwd(), '.env') });
  dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../../.env') });
  dotenv.config({ path: path.resolve(__dirname, '../../../../.env') });
}

import { NestFactory } from '@nestjs/core';
import { ValidationPipe } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { json, urlencoded } from 'express';
import helmet from 'helmet';
import { AppModule } from './app.module';
import { GlobalHttpExceptionFilter } from './common/filters/http-exception.filter';

async function bootstrap() {
  // Baileys (WhatsApp socket) is known for occasional unhandled rejections on
  // connection churn. Log them instead of letting Node's default behavior kill
  // the whole API process.
  process.on('unhandledRejection', (reason: unknown) => {
    console.error('[unhandledRejection]', reason);
  });

  // Passport photos and staff documents arrive as base64 JSON. The Express
  // default (100 KB) cannot hold them.
  const app = await NestFactory.create(AppModule, { bodyParser: false });

  // CORS and helmet must be registered BEFORE the body parsers. When a body is
  // rejected - too large, or malformed JSON - Express answers straight from the
  // parser middleware, so a CORS registration placed after it never runs. The
  // browser then reports a missing Access-Control-Allow-Origin and
  // net::ERR_FAILED instead of the real error, which is what surfaces as
  // "Failed to fetch" in the portal. Registering CORS first means every
  // response carries the header and the true reason reaches the user.
  app.use(helmet());
  app.enableCors({
    origin: true,
    methods: 'GET,HEAD,PUT,PATCH,POST,DELETE,OPTIONS',
    credentials: true,
  });

  // A personnel file carries a photograph plus several documents, each up to
  // 10 MB and each base64-encoded on the way here, so the body has to be able
  // to carry what uploadFile accepts. Ten megabytes was less than a single
  // 10 MB document once encoded.
  app.use(json({ limit: '50mb' }));
  app.use(urlencoded({ extended: true, limit: '50mb' }));

  // Global prefixes and filters
  app.setGlobalPrefix('api/v1');
  app.useGlobalFilters(new GlobalHttpExceptionFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      transform: true,
      forbidNonWhitelisted: true,
    }),
  );

  // OpenAPI / Swagger Documentation
  const config = new DocumentBuilder()
    .setTitle('Calyvia Wellness Center Management System API')
    .setDescription(
      'Production HMIS/EMR REST API for Calyvia Wellness Center (Ruiru, Kenya). Covers all 28 clinical, operational, and financial domains.',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, config);
  SwaggerModule.setup('api/docs', app, document);

  const port = process.env.PORT || 4000;
  await app.listen(port);
  console.log(`[Calyvia API] Server listening on http://localhost:${port}/api/v1`);
  console.log(`[Calyvia API] Swagger documentation ready at http://localhost:${port}/api/docs`);
}

bootstrap();
