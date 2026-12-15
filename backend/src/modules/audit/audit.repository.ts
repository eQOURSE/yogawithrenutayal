import { Inject, Injectable } from '@nestjs/common';
import type { ClientSession, Db } from 'mongodb';
import { MONGO_DB } from '../../core/database/mongo.tokens';

@Injectable()
export class AuditRepository {
  private readonly db: Db;
  private readonly events: ReturnType<Db['collection']>;
  private readonly chain;
  constructor(@Inject(MONGO_DB) db: Db) {
    this.db = db;
    this.events = db.collection('audit_events');
    this.chain = db.collection<{ _id: 'head'; seq: number; hash: string }>('audit_chain');
  }
  head(session: ClientSession) {
    return this.chain
      .findOne({ _id: 'head' }, { session })
      .then((head) => head)
      .catch((error: unknown) => {
        if ((error as { code?: number }).code === 26) return null;
        throw error;
      });
  }
  insert(event: Record<string, unknown>, session: ClientSession) {
    return this.events.insertOne(event, { session }).then(() => undefined);
  }
  async advanceHead(previousSeq: number, seq: number, hash: string, session: ClientSession) {
    const result = await this.chain.updateOne(
      { _id: 'head', seq: previousSeq },
      { $set: { seq, hash } },
      { session },
    );
    return result.matchedCount === 1;
  }
  async page(
    filter: Record<string, unknown>,
    limit: number,
    cursor?: number,
  ): Promise<Array<Record<string, unknown>>> {
    const query =
      cursor === undefined ? filter : { ...filter, seq: { ...((filter.seq as object) ?? {}), $lt: cursor } };
    return this.events
      .find(query)
      .sort({ seq: -1 })
      .limit(limit + 1)
      .toArray();
  }
  findAscending(batchSize = 100) {
    return this.events.find().sort({ seq: 1 }).batchSize(batchSize);
  }
  getChainHead() {
    return this.chain.findOne({ _id: 'head' });
  }
}
