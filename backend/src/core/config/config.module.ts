import { Global, Module } from '@nestjs/common';
import { loadConfig } from './config.schema';
import { APP_CONFIG } from './config.tokens';

/** Validates process.env once at boot. An invalid environment stops the process. */
@Global()
@Module({
  providers: [{ provide: APP_CONFIG, useFactory: () => loadConfig(process.env) }],
  exports: [APP_CONFIG],
})
export class ConfigModule {}
