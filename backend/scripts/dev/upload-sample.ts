import { open, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { loadConfig } from '../../src/core/config/config.schema';
import { parseCliArgs } from '../../src/cli/cli-args';
import { getStaffIdToken } from './staff-token';
import { formatCliFailure } from '../../src/cli/cli-error';

function cookie(response: Response) {
  return (
    (
      (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()[0] ??
      response.headers.get('set-cookie') ??
      ''
    ).split(';', 1)[0] ?? ''
  );
}

async function main(argv: string[]) {
  const args = parseCliArgs(argv, {
    script: 'dev:upload-sample',
    required: ['media', 'file'],
    optional: ['base-url', 'email'],
    usage: "Usage: npm run dev:upload-sample '--' --media <id> --file <mp4> [--email <staff email>]",
  });
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test')
    throw new Error('Dev helper is allowed only in dev or test');
  const config = loadConfig(process.env);
  const password = process.env.DEV_STAFF_PASSWORD;
  const email = (args.email as string | undefined) ?? process.env.DEV_STAFF_EMAIL;
  if (!password) throw new Error('DEV_STAFF_PASSWORD is required');
  if (!email) throw new Error('DEV_STAFF_EMAIL or --email is required');
  const base = (args['base-url'] as string | undefined) ?? `http://127.0.0.1:${config.PORT}`;
  const idToken = await getStaffIdToken(email, password);
  const signIn = await fetch(`${base}/v1/admin/auth/sessions`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken }),
  });
  if (!signIn.ok) throw new Error(`Staff sign-in failed: ${signIn.status}`);
  const sessionCookie = cookie(signIn);
  const csrf = ((await signIn.json()) as { csrfToken: string }).csrfToken;
  const filePath = args.file as string;
  const fileSize = (await stat(filePath)).size;
  const start = await fetch(`${base}/v1/admin/media/${args.media}/upload`, {
    method: 'POST',
    headers: { Cookie: sessionCookie, 'X-CSRF-Token': csrf, 'content-type': 'application/json' },
    body: JSON.stringify({
      fileName: basename(args.file as string),
      sizeBytes: fileSize,
      contentType: 'video/mp4',
    }),
  });
  if (start.status !== 201) throw new Error(`Upload start failed: ${start.status}`);
  const session = (await start.json()) as { partSize: number; partCount: number };
  const parts: { partNumber: number; etag: string }[] = [];
  const half = Math.ceil(session.partCount / 2);
  const links = async (partNumbers: number[]) =>
    (await (
      await fetch(`${base}/v1/admin/media/${args.media}/upload/part-urls`, {
        method: 'POST',
        headers: { Cookie: sessionCookie, 'X-CSRF-Token': csrf, 'content-type': 'application/json' },
        body: JSON.stringify({ partNumbers }),
      })
    ).json()) as { parts: { partNumber: number; url: string }[] };
  const upload = async (numbers: number[]) => {
    for (const item of (await links(numbers)).parts) {
      const startAt = (item.partNumber - 1) * session.partSize;
      const endAt = Math.min(fileSize, startAt + session.partSize);
      const handle = await open(filePath, 'r');
      const buffer = Buffer.alloc(endAt - startAt);
      try {
        await handle.read(buffer, 0, buffer.length, startAt);
      } finally {
        await handle.close();
      }
      const result = await fetch(item.url, { method: 'PUT', body: buffer });
      if (!result.ok) throw new Error(`Part ${item.partNumber} failed: ${result.status}`);
      parts.push({ partNumber: item.partNumber, etag: result.headers.get('etag')! });
    }
  };
  await upload(Array.from({ length: half }, (_, index) => index + 1));
  const resumed = await fetch(`${base}/v1/admin/media/${args.media}/upload`, {
    headers: { Cookie: sessionCookie },
  });
  if (!resumed.ok) throw new Error(`Resume failed: ${resumed.status}`);
  const existing = (await resumed.json()) as { uploadedParts?: { partNumber: number; etag: string }[] };
  parts.push(...(existing.uploadedParts ?? []));
  const done = new Set((existing.uploadedParts ?? []).map((part) => part.partNumber));
  await upload(
    Array.from({ length: session.partCount }, (_, index) => index + 1).filter((part) => !done.has(part)),
  );
  const complete = await fetch(`${base}/v1/admin/media/${args.media}/upload/complete`, {
    method: 'POST',
    headers: { Cookie: sessionCookie, 'X-CSRF-Token': csrf, 'content-type': 'application/json' },
    body: JSON.stringify({ parts: parts.sort((a, b) => a.partNumber - b.partNumber) }),
  });
  if (!complete.ok) throw new Error(`Upload complete failed: ${complete.status}`);
  const result = (await complete.json()) as { processingStatus: string };
  process.stdout.write(`${result.processingStatus}\n`);
}

if (require.main === module)
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(formatCliFailure('Upload sample failed', error));
    process.exitCode = 1;
  });
