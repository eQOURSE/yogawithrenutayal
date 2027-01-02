import { ObjectId, type ClientSession, type Db } from 'mongodb';
import { loadConfig, type AppConfig } from '../../src/core/config/config.schema';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { SystemClock, type Clock } from '../../src/core/clock/clock';
import { IstCalendar } from '../../src/core/clock/ist-calendar';
import { createMongoClient } from '../../src/core/database/mongo-client';
import { TransactionRunner } from '../../src/core/database/transaction-runner';
import { AppError } from '../../src/core/errors/app-error';
import { AuditRepository } from '../../src/modules/audit/audit.repository';
import { AuditService } from '../../src/modules/audit/audit.service';
import type { MediaAsset } from '../../src/modules/media/media.types';
import { MediaRepository } from '../../src/modules/media/media.repository';
import { DEV_MEDIA_PRESETS } from '../../src/modules/media/media.service';
import { PremiereRepository } from '../../src/modules/premieres/premiere.repository';
import { PremiereService, type PremiereActor } from '../../src/modules/premieres/premiere.service';
import { DefaultStudentEntitlement } from '../../src/modules/premieres/student-entitlement';
import { formatCliFailure } from '../../src/cli/cli-error';

// Seed-only repository write. Task 21 owns the real transition to ready.
async function readyDevPlaceholder(db: Db, asset: MediaAsset, now: Date, session: ClientSession) {
  const result = await db
    .collection<MediaAsset>('media_assets')
    .updateOne(
      { _id: asset._id, title: asset.title, deletedAt: { $exists: false } },
      { $set: { processingStatus: 'ready', durationSeconds: 600, updatedAt: now } },
      { session },
    );
  if (result.matchedCount !== 1 || result.modifiedCount !== 1) {
    throw new Error('Placeholder media readiness write did not complete');
  }
}

function requireSeedEnvironment(environment: string | undefined): void {
  if (environment !== 'dev' && environment !== 'test') {
    throw new AppError('DEV_PREMIERE_ENV_REQUIRED', 'Premiere seed is only available in dev or test', 403);
  }
}

export async function seedPremiere(config: AppConfig, clock: Clock) {
  requireSeedEnvironment(config.APP_ENV);
  const client = createMongoClient(config, 'yoga-seed-premiere');
  try {
    const calendar = new IstCalendar();
    const db = client.db(config.MONGODB_DB);
    const media = new MediaRepository(db);
    const transaction = new TransactionRunner(client);
    const audit = new AuditService(new AuditRepository(db), clock);
    const premieres = new PremiereService(
      new PremiereRepository(db),
      media,
      transaction,
      clock,
      calendar,
      audit,
      new DefaultStudentEntitlement(config),
    );
    const ids = DEV_MEDIA_PRESETS.map((preset) => new ObjectId(preset.key));
    const { owner, readied } = await transaction.run(async (session) => {
      const assets = await media.findAssets(ids, session);
      const byId = new Map(assets.map((asset) => [asset._id.toHexString(), asset]));
      for (const preset of DEV_MEDIA_PRESETS) {
        const asset = byId.get(preset.key);
        if (asset?.title !== `DEV PLACEHOLDER - ${preset.category}` || asset.deletedAt !== undefined) {
          throw new AppError(
            'DEV_PREMIERE_MEDIA_REQUIRED',
            'Run dev:seed-media first. Three active DEV PLACEHOLDER media assets are required.',
            409,
          );
        }
      }
      const owner = await media.findBootstrappedOwner(session);
      if (!owner)
        throw new AppError(
          'DEV_MEDIA_OWNER_REQUIRED',
          'Bootstrap the staff owner before seeding premieres',
          409,
        );
      let readied = 0;
      const now = clock.now();
      for (const preset of DEV_MEDIA_PRESETS) {
        const asset = byId.get(preset.key)!;
        if (asset.processingStatus === 'ready' && asset.durationSeconds === 600) continue;
        await readyDevPlaceholder(db, asset, now, session);
        readied++;
      }
      return { owner, readied };
    });

    const actor: PremiereActor = { staffId: owner._id, audit: { type: 'cli' } };
    const fallback = await premieres.updateFallback(
      ids.map((id) => id.toHexString()),
      actor,
    );
    const today = calendar.istDayOf(clock.now());
    let scheduled = 0;
    for (const [index, id] of ids.slice(0, 2).entries()) {
      try {
        await premieres.schedule(
          { istDay: calendar.addIstDays(today, index + 1), mediaId: id.toHexString() },
          actor,
        );
        scheduled++;
      } catch (error) {
        if (!(error instanceof AppError) || error.code !== 'PREMIERE_DAY_TAKEN') throw error;
      }
    }

    return { readied, fallbackLists: Number(fallback.changed), scheduled };
  } finally {
    await client.close();
  }
}

async function main(): Promise<void> {
  loadLocalEnvFile();
  requireSeedEnvironment(process.env.APP_ENV);
  const { readied, fallbackLists, scheduled } = await seedPremiere(
    loadConfig(process.env),
    new SystemClock(),
  );
  process.stdout.write(
    `Readied ${readied} media, updated ${fallbackLists} fallback list${fallbackLists === 1 ? '' : 's'}, scheduled ${scheduled} days\n`,
  );
}

if (require.main === module) {
  void main().catch((error: unknown) => {
    if (
      error instanceof AppError &&
      ['DEV_PREMIERE_ENV_REQUIRED', 'DEV_PREMIERE_MEDIA_REQUIRED', 'DEV_MEDIA_OWNER_REQUIRED'].includes(
        error.code,
      )
    ) {
      process.stderr.write(error.message + '\n');
      process.exitCode = error.code === 'DEV_PREMIERE_ENV_REQUIRED' ? 2 : 1;
    } else {
      process.stderr.write(formatCliFailure('Premiere seed failed', error));
      process.exitCode = 1;
    }
  });
}
