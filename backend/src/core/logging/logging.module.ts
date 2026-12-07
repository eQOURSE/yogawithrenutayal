import { Global, Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';
import type { DestinationStream } from 'pino';
import type { AppConfig } from '../config/config.schema';
import { APP_CONFIG } from '../config/config.tokens';
import { LOG_DESTINATION } from './logging.tokens';
import { buildPinoOptions } from './redaction';
import { resolveRequestId } from './request-id';

@Global()
@Module({
  providers: [{ provide: LOG_DESTINATION, useValue: undefined }],
  exports: [LOG_DESTINATION],
})
class LogDestinationModule {}

/**
 * Structured JSON logs with request ids and PII redaction. Request bodies are never
 * logged; credential headers are censored.
 */
@Module({
  imports: [
    LogDestinationModule,
    LoggerModule.forRootAsync({
      inject: [APP_CONFIG, LOG_DESTINATION],
      useFactory: (config: AppConfig, destination: DestinationStream | undefined) => {
        const options = {
          ...buildPinoOptions(config.LOG_LEVEL),
          genReqId: resolveRequestId,
          customProps: () => ({ env: config.APP_ENV }),
          quietReqLogger: true,
          // Keep request logs minimal. Query strings are dropped because search
          // terms and identifiers can carry PII.
          serializers: {
            req: (req: { id: unknown; method: string; url: string; headers: Record<string, unknown> }) => ({
              id: req.id,
              method: req.method,
              path: req.url.split('?')[0],
              headers: { authorization: req.headers.authorization, cookie: req.headers.cookie },
            }),
            res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
          },
        };
        return { pinoHttp: destination ? [options, destination] : options };
      },
    }),
  ],
})
export class LoggingModule {}
