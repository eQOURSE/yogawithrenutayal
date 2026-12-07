import { Module } from '@nestjs/common';

/** Root module for the background job process (main.jobs.ts). No HTTP listener. */
@Module({})
export class JobsModule {}
