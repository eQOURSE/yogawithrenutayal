import { Global, Module } from '@nestjs/common';
import { Clock, SystemClock } from './clock';
import { IstCalendar } from './ist-calendar';

/** Provides `Clock` (overridable in tests) and the stateless `IstCalendar`. */
@Global()
@Module({
  providers: [{ provide: Clock, useClass: SystemClock }, IstCalendar],
  exports: [Clock, IstCalendar],
})
export class ClockModule {}
