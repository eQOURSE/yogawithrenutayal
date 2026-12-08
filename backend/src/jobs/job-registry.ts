import { Injectable } from '@nestjs/common';
import type { JobHandler } from './job.types';

@Injectable()
export class JobRegistry {
  private readonly handlers = new Map<string, JobHandler<Record<string, unknown>>>();

  register<P extends Record<string, unknown>>(handler: JobHandler<P>): void {
    const { type } = handler.definition;
    if (this.handlers.has(type)) throw new Error(`Job type already registered: ${type}`);
    this.handlers.set(type, handler);
  }

  get(type: string): JobHandler<Record<string, unknown>> | undefined {
    return this.handlers.get(type);
  }

  types(): string[] {
    return [...this.handlers.keys()];
  }
}
