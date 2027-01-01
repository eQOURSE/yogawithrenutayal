import { randomBytes } from 'node:crypto';
import { ObjectId } from 'mongodb';
import { parseCliArgs } from '../../src/cli/cli-args';
import { loadConfig } from '../../src/core/config/config.schema';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { createMongoClient } from '../../src/core/database/mongo-client';
import { LocalDiskStorage } from '../../src/platform/storage/local-disk-storage';
import { encodeMedia } from '../../src/workers/encoder/encoder';

async function main(argv: string[]): Promise<void> {
  const args = parseCliArgs(argv, {
    script: 'dev:encode-sample',
    required: ['media'],
    usage: "Usage: npm run dev:encode-sample '--' --media <24-hex id>",
  });
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev') throw new Error('Encoder sample is allowed only in dev');
  const mediaId = args.media as string;
  if (!/^[0-9a-f]{24}$/.test(mediaId))
    throw new Error('Invalid --media: expected a 24-character hexadecimal media id');
  const config = loadConfig(process.env);
  const client = createMongoClient(config, 'yoga-encode-sample');
  try {
    const media = await client
      .db(config.MONGODB_DB)
      .collection('media_assets')
      .findOne({ _id: new ObjectId(mediaId) });
    if (!media) throw new Error('Media not found');
    if (typeof media.sourceKey !== 'string' || media.sourceKey.length === 0)
      throw new Error('Media has no sourceKey yet');
    const storage = new LocalDiskStorage({
      root: config.LOCAL_STORAGE_ROOT!,
      signingSecret: config.STORAGE_SIGNING_SECRET!,
      baseUrl: config.STORAGE_PUBLIC_BASE_URL,
    });
    const result = await encodeMedia(
      { mediaId, sourceKey: media.sourceKey, encodeId: randomBytes(16).toString('hex') },
      { storage, heartbeat: () => undefined },
    );
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } finally {
    await client.close();
  }
}

if (require.main === module)
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Encoder sample failed'}\n`);
    process.exitCode = 1;
  });
