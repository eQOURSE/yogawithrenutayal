import type { ClientSession } from 'mongodb';
import type { Clock } from '../../core/clock/clock';
import type { AuditAction } from './audit-actions';

export interface AuditRepository {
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
    private readonly repository: AuditRepository,
    private readonly clock: Clock,
  ) {}

  async record(_input: AuditRecordInput, _session: ClientSession): Promise<void> {
    throw new Error('not implemented');
  }
}
