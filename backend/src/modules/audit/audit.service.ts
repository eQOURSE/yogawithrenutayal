import { Inject } from '@nestjs/common';
import type { ClientSession } from 'mongodb';
import type { Clock } from '../../core/clock/clock';
import { Clock as ClockToken } from '../../core/clock/clock';
import type { AuditAction } from './audit-actions';
import { SENSITIVE_KEYS } from '../../core/logging/redaction';
import { computeHash } from './audit-hash';
import { AuditRepository as AuditRepositoryImpl } from './audit.repository';

export interface AuditRepository {
  isAvailable?(): Promise<boolean>;
  head(session: ClientSession): Promise<{ seq: number; hash: string }>;
  insert(event: Record<string, unknown>, session: ClientSession): Promise<void>;
  advanceHead(previousSeq: number, seq: number, hash: string, session: ClientSession): Promise<boolean>;
}

export interface AuditRecordInput {
  action: AuditAction;
  actor: { type: 'staff' | 'system' | 'cli'; staffId?: unknown };
  target: { type: string; id: string };
  reason?: string;
  metadata: Record<string, string | number | boolean | null>;
}

export class AuditService {
  constructor(
    @Inject(AuditRepositoryImpl) private readonly repository: AuditRepository,
    @Inject(ClockToken) private readonly clock: Clock,
  ) {}

  isAvailable(): Promise<boolean> {
    return (this.repository.isAvailable?.() ?? Promise.resolve(true)).catch(() => false);
  }

  async record(input: AuditRecordInput, session: ClientSession): Promise<void> {
    if (!session) throw new Error('AuditService.record requires a transaction session');
    if (!input || !input.action || !input.actor || !input.target || !input.metadata) {
      throw new Error('AUDIT_EVENT_INVALID');
    }
    if (input.reason && input.reason.length > 500) throw new Error('AUDIT_EVENT_INVALID');
    const sensitive = new Set(SENSITIVE_KEYS.map((key) => key.toLowerCase()));
    if (Object.keys(input.metadata).some((key) => sensitive.has(key.toLowerCase())))
      throw new Error('AUDIT_EVENT_INVALID');
    if (
      Object.values(input.metadata).some(
        (value) => value !== null && !['string', 'number', 'boolean'].includes(typeof value),
      )
    )
      throw new Error('AUDIT_EVENT_INVALID');
    const head = await this.repository.head(session);
    const event: Record<string, unknown> = {
      seq: head.seq + 1,
      at: this.clock.now(),
      actor: input.actor,
      action: input.action,
      target: input.target,
      ...(input.reason ? { reason: input.reason } : {}),
      metadata: input.metadata,
      prevHash: head.hash,
    };
    const hash = computeHash(event);
    await this.repository.insert({ ...event, hash }, session);
    const advanced = await this.repository.advanceHead(head.seq, head.seq + 1, hash, session);
    if (!advanced) throw new Error('AUDIT_CHAIN_CONFLICT');
  }
}
