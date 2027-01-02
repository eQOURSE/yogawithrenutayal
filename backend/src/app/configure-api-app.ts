import { VersioningType } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import cookieParser from 'cookie-parser';
import type { NextFunction, Request, Response } from 'express';
import helmet from 'helmet';
import { Logger } from 'nestjs-pino';
import type { AppConfig } from '../core/config/config.schema';
import { APP_CONFIG } from '../core/config/config.tokens';
import { toErrorResponse } from '../core/errors/global-exception.filter';
import { REQUEST_ID_HEADER } from '../core/logging/request-id';

export const JSON_BODY_LIMIT = '256kb';

/**
 * Shared HTTP setup for main.api.ts and the e2e test harness, so tests exercise
 * the same routing and middleware as production.
 */
export function configureApiApp(app: NestExpressApplication): NestExpressApplication {
  const config = app.get<AppConfig>(APP_CONFIG);

  app.useLogger(app.get(Logger));
  app.set('trust proxy', config.TRUST_PROXY_HOPS);
  app.set('case sensitive routing', true);
  app.set('strict routing', true);
  app.disable('x-powered-by');

  app.use(helmet());
  app.enableCors({
    origin: (origin, callback) =>
      callback(null, origin !== undefined && config.ADMIN_ORIGINS.includes(origin)),
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-Firebase-Token',
      'X-CSRF-Token',
      'X-Reauth-Token',
      'X-Request-Id',
    ],
    exposedHeaders: [REQUEST_ID_HEADER, 'ETag'],
    maxAge: 600,
  });

  app.useBodyParser('json', { limit: JSON_BODY_LIMIT });
  app.useBodyParser('urlencoded', { limit: JSON_BODY_LIMIT, extended: false });
  // Body-parser failures happen before routing, so Nest filters never see them.
  app.use((err: unknown, _req: Request, res: Response, next: NextFunction) => {
    if (res.headersSent) return next(err);
    const { status, body } = toErrorResponse(err);
    res.status(status).json(body);
  });
  app.use(cookieParser());

  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.enableShutdownHooks();
  return app;
}
