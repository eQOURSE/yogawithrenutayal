import { open, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { loadConfig, type AppConfig } from '../../src/core/config/config.schema';
import { parseCliArgs } from '../../src/cli/cli-args';
import { getStaffIdToken as fetchStaffIdToken } from './staff-token';

type UploadPart = { partNumber: number; etag: string };
type UploadSession = { partSize: number; partCount: number; uploadedParts?: UploadPart[] };

export interface UploadSampleDependencies {
  config?: Pick<AppConfig, 'PORT'>;
  email?: string;
  password?: string;
  fetchImpl?: typeof fetch;
  getStaffIdToken?: typeof fetchStaffIdToken;
}

function cookie(response: Response) {
  return (
    (
      (response.headers as Headers & { getSetCookie?: () => string[] }).getSetCookie?.()[0] ??
      response.headers.get('set-cookie') ??
      ''
    ).split(';', 1)[0] ?? ''
  );
}

async function failHttp(response: Response, step: string): Promise<never> {
  let code = 'UNKNOWN';
  try {
    const body = (await response.clone().json()) as { error?: { code?: string } };
    code = body.error?.code ?? code;
  } catch {
    // Keep failures safe and deterministic when the API did not return JSON.
  }
  throw new Error(`${step}: ${response.status} ${code}`);
}

async function requireOk(response: Response, step: string): Promise<Response> {
  if (!response.ok) await failHttp(response, step);
  return response;
}

export async function uploadSample(argv: string[], dependencies: UploadSampleDependencies = {}) {
  const args = parseCliArgs(argv, {
    script: 'dev:upload-sample',
    required: ['media', 'file'],
    optional: ['base-url', 'email'],
    usage: "Usage: npm run dev:upload-sample '--' --media <id> --file <mp4> [--email <staff email>]",
  });
  const mediaId = args.media as string;
  if (!/^[0-9a-f]{24}$/.test(mediaId))
    throw new Error('Invalid --media: expected a 24-character hexadecimal media id');

  const filePath = args.file as string;
  if (!/\.mp4$/i.test(filePath)) throw new Error('Invalid --file: expected an .mp4 file');
  let fileSize: number;
  try {
    fileSize = (await stat(filePath)).size;
  } catch {
    throw new Error(`File not found: ${filePath}`);
  }

  const config = dependencies.config ?? loadConfig(process.env);
  const password = dependencies.password ?? process.env.DEV_STAFF_PASSWORD;
  const email = dependencies.email ?? (args.email as string | undefined) ?? process.env.DEV_STAFF_EMAIL;
  if (!password) throw new Error('DEV_STAFF_PASSWORD is required');
  if (!email) throw new Error('DEV_STAFF_EMAIL or --email is required');
  const fetchImpl = dependencies.fetchImpl ?? fetch;
  const getStaffIdToken = dependencies.getStaffIdToken ?? fetchStaffIdToken;
  const base = (args['base-url'] as string | undefined) ?? `http://127.0.0.1:${config.PORT}`;
  const idToken = await getStaffIdToken(email, password, fetchImpl);
  const signIn = await requireOk(
    await fetchImpl(`${base}/v1/admin/auth/sessions`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken }),
    }),
    'Staff sign-in failed',
  );
  const sessionCookie = cookie(signIn);
  const csrf = ((await signIn.json()) as { csrfToken: string }).csrfToken;
  const sessionHeaders = { Cookie: sessionCookie, 'X-CSRF-Token': csrf, 'content-type': 'application/json' };
  const api = async (path: string, init: RequestInit, step: string) =>
    requireOk(await fetchImpl(`${base}${path}`, init), step);

  const start = await api(
    `/v1/admin/media/${mediaId}/upload`,
    {
      method: 'POST',
      headers: sessionHeaders,
      body: JSON.stringify({
        fileName: basename(filePath),
        sizeBytes: fileSize,
        contentType: 'video/mp4',
      }),
    },
    'Upload start failed',
  );
  const session = (await start.json()) as UploadSession;
  const links = async (partNumbers: number[]) => {
    const response = await api(
      `/v1/admin/media/${mediaId}/upload/part-urls`,
      {
        method: 'POST',
        headers: sessionHeaders,
        body: JSON.stringify({ partNumbers }),
      },
      'Part URL request failed',
    );
    return (await response.json()) as { parts: { partNumber: number; url: string }[] };
  };
  const upload = async (numbers: number[]) => {
    if (numbers.length === 0) return;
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
      await requireOk(
        await fetchImpl(item.url, { method: 'PUT', body: buffer }),
        `Part ${item.partNumber} failed`,
      );
    }
  };

  const half = Math.ceil(session.partCount / 2);
  await upload(Array.from({ length: half }, (_, index) => index + 1));
  const resumed = await api(
    `/v1/admin/media/${mediaId}/upload`,
    { headers: { Cookie: sessionCookie } },
    'Resume failed',
  );
  const existing = (await resumed.json()) as UploadSession;
  const done = new Set((existing.uploadedParts ?? []).map((part) => part.partNumber));
  await upload(
    Array.from({ length: session.partCount }, (_, index) => index + 1).filter((part) => !done.has(part)),
  );

  const finalStatus = await api(
    `/v1/admin/media/${mediaId}/upload`,
    { headers: { Cookie: sessionCookie } },
    'Final upload status failed',
  );
  const completedSession = (await finalStatus.json()) as UploadSession;
  const complete = await api(
    `/v1/admin/media/${mediaId}/upload/complete`,
    {
      method: 'POST',
      headers: sessionHeaders,
      body: JSON.stringify({
        parts: (completedSession.uploadedParts ?? [])
          .map(({ partNumber, etag }) => ({ partNumber, etag }))
          .sort((a, b) => a.partNumber - b.partNumber),
      }),
    },
    'Upload complete failed',
  );
  const result = (await complete.json()) as { processingStatus: string };
  process.stdout.write(`${result.processingStatus}\n`);
  return result;
}

async function main(argv: string[]) {
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test')
    throw new Error('Dev helper is allowed only in dev or test');
  await uploadSample(argv);
}

if (require.main === module)
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(`${error instanceof Error ? error.message : 'Upload sample failed: UNKNOWN'}\n`);
    process.exitCode = 1;
  });
