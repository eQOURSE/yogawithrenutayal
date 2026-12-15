import { Inject, Injectable } from '@nestjs/common';
import { MongoServerError, ObjectId } from 'mongodb';
import type { ClientSession } from 'mongodb';
import { z } from 'zod';
import type { Clock } from '../../core/clock/clock';
import { Clock as ClockToken } from '../../core/clock/clock';
import { AppError } from '../../core/errors/app-error';
import { SENSITIVE_KEYS } from '../../core/logging/redaction';
import { computeHash } from './audit-hash';
import { AUDIT_ACTIONS } from './audit-actions';
import { AuditRepository } from './audit.repository';

export interface AuditRecordInput {
  action: (typeof AUDIT_ACTIONS)[number];
  actor: { type: 'staff'; staffId: ObjectId } | { type: 'system' | 'cli' };
  target: { type: string; id: string };
  reason?: string;
  metadata: Record<string, string | number | boolean | null>;
}

const metadataSchema = z
  .record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()]))
  .superRefine((metadata, context) => {
    const sensitive = new Set(SENSITIVE_KEYS.map((key) => key.toLowerCase()));
    for (const key of Object.keys(metadata)) {
      if (sensitive.has(key.toLowerCase())) context.addIssue({ code: 'custom', message: 'invalid metadata' });
    }
  });

export const auditRecordSchema = z.object({
  action: z.enum(AUDIT_ACTIONS),
  actor: z.discriminatedUnion('type', [
    z
      .object({
        type: z.literal('staff'),
        staffId: z.union([
          z.instanceof(ObjectId),
          z
            .string()
            .regex(/^[0-9a-fA-F]{24}$/)
            .transform((id) => new ObjectId(id)),
        ]),
      })
      .strict(),
    z.object({ type: z.enum(['system', 'cli']) }).strict(),
  ]),
  target: z.object({ type: z.string().min(1), id: z.string().min(1) }),
  reason: z.string().max(500).optional(),
  metadata: metadataSchema,
});

@Injectable()
export class AuditService {
  constructor(
    private readonly repository: AuditRepository,
    @Inject(ClockToken) private readonly clock: Clock,
  ) {}

  async record(input: AuditRecordInput, session: ClientSession): Promise<void> {
    if (!session) throw new Error('AuditService.record requires a transaction session');
    let actor: AuditRecordInput['actor'];
    try {
      const parsed = auditRecordSchema.parse(input);
      actor = parsed.actor;
    } catch {
      throw new AppError('AUDIT_EVENT_INVALID', 'Invalid audit event', 500);
    }
    const head = await this.repository.head(session);
    if (!head) throw new AppError('AUDIT_CHAIN_UNAVAILABLE', 'Audit log unavailable', 503);
    const event: Record<string, unknown> = {
      seq: head.seq + 1,
      at: this.clock.now(),
      actor,
      action: input.action,
      target: input.target,
      ...(input.reason ? { reason: input.reason } : {}),
      metadata: input.metadata,
      prevHash: head.hash,
    };
    const hash = computeHash(event);
    await this.repository.insert({ ...event, hash }, session);
    const advanced = await this.repository.advanceHead(head.seq, head.seq + 1, hash, session);
    if (!advanced) {
      const error = new MongoServerError({ message: 'Audit chain conflict', code: 112 });
      error.addErrorLabel('TransientTransactionError');
      throw error;
    }
  }
}
