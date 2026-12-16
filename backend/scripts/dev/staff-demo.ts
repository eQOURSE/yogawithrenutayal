import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { loadConfig } from '../../src/core/config/config.schema';
import { parseCliArgs } from '../../src/cli/cli-args';
import { getStaffIdToken } from './staff-token';
import { formatCliFailure } from '../../src/cli/cli-error';

interface DemoDeps {
  tokenSource?: (email: string) => Promise<string>;
  sleep?: (milliseconds: number) => Promise<void>;
  fetchImpl?: typeof fetch;
  emit?: (line: string) => void;
}

function resultLine(name: string, actual: number, expected: number): string {
  return `${name}: ${actual} (expected ${expected}) ${actual === expected ? 'PASS' : 'FAIL'}`;
}

function sessionCookie(response: Response): string {
  const headers = response.headers as Headers & { getSetCookie?: () => string[] };
  const setCookie = headers.getSetCookie?.()[0] ?? headers.get('set-cookie') ?? '';
  return setCookie.split(';', 1)[0] ?? '';
}

async function responseJson(response: Response): Promise<{ csrfToken?: string }> {
  try {
    return (await response.json()) as { csrfToken?: string };
  } catch {
    return {};
  }
}

async function distinctToken(
  email: string,
  previous: string,
  tokenSource: (address: string) => Promise<string>,
  sleep: (milliseconds: number) => Promise<void>,
): Promise<string> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const token = await tokenSource(email);
    if (token !== previous) return token;
    if (attempt < 2) await sleep(1100);
  }
  throw new Error('Firebase returned the same ID token repeatedly; wait and retry the demo.');
}

export async function runStaffDemo(argv: string[], deps: DemoDeps = {}): Promise<number> {
  const parsed = parseCliArgs(argv, {
    script: 'dev:staff-demo',
    required: ['email'],
    optional: ['base-url'],
    hintFlag: 'email',
    usage: "Usage: npm run dev:staff-demo '--' --email <email> [--base-url <url>]",
  });
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test')
    throw new Error('Dev helper is allowed only in dev or test');
  const password = process.env.DEV_STAFF_PASSWORD;
  if (!password) throw new Error('DEV_STAFF_PASSWORD is required');
  const email = parsed.email as string;
  const fetchImpl = deps.fetchImpl ?? fetch;
  const baseUrl =
    (parsed['base-url'] as string | undefined) ?? `http://127.0.0.1:${loadConfig(process.env).PORT}`;
  const emit = deps.emit ?? ((line: string) => process.stdout.write(`${line}\n`));
  const tokenSource =
    deps.tokenSource ?? ((address: string) => getStaffIdToken(address, password, fetchImpl));
  const sleep =
    deps.sleep ??
    ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const request = (path: string, init?: RequestInit) => fetchImpl(`${baseUrl}${path}`, init);
  let previousToken = await tokenSource(email);
  let signIn: Response;
  try {
    signIn = await request('/v1/admin/auth/sessions', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken: previousToken }),
    });
  } catch {
    process.stderr.write(`API not reachable at ${baseUrl}. Is "npm run start:api" running?\n`);
    return 1;
  }
  if (signIn.status !== 201) {
    emit(resultLine('1. POST /v1/admin/auth/sessions', signIn.status, 201));
    return 1;
  }
  const cookie = sessionCookie(signIn);
  const csrfToken = (await responseJson(signIn)).csrfToken ?? '';
  let failed = false;
  const check = (name: string, response: Response, expected: number) => {
    emit(resultLine(name, response.status, expected));
    failed ||= response.status !== expected;
  };
  check('1. POST /v1/admin/auth/sessions', signIn, 201);
  check('2. GET /v1/admin/me', await request('/v1/admin/me', { headers: { Cookie: cookie } }), 200);
  check(
    '3. DELETE /v1/admin/auth/sessions/current without X-CSRF-Token',
    await request('/v1/admin/auth/sessions/current', { method: 'DELETE', headers: { Cookie: cookie } }),
    403,
  );
  check(
    '4. DELETE with the X-CSRF-Token from step 1',
    await request('/v1/admin/auth/sessions/current', {
      method: 'DELETE',
      headers: { Cookie: cookie, 'X-CSRF-Token': csrfToken },
    }),
    204,
  );
  check(
    '5. GET /v1/admin/me with the same cookie',
    await request('/v1/admin/me', { headers: { Cookie: cookie } }),
    401,
  );

  const firstToken = await distinctToken(email, previousToken, tokenSource, sleep);
  previousToken = firstToken;
  const firstSession = await request('/v1/admin/auth/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken: firstToken }),
  });
  check('6a. FR-111: first sign-in', firstSession, 201);
  const firstCookie = sessionCookie(firstSession);
  const firstCsrf = (await responseJson(firstSession)).csrfToken ?? '';
  const secondToken = await distinctToken(email, previousToken, tokenSource, sleep);
  const secondSession = await request('/v1/admin/auth/sessions', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ idToken: secondToken }),
  });
  check('6b. FR-111: second sign-in', secondSession, 201);
  const secondCookie = sessionCookie(secondSession);
  const signedOut = await request('/v1/admin/auth/sessions/current', {
    method: 'DELETE',
    headers: { Cookie: firstCookie, 'X-CSRF-Token': firstCsrf },
  });
  check('6c. FR-111: sign out first session', signedOut, 204);
  const transferred = await request('/v1/admin/me', { headers: { Cookie: secondCookie } });
  check('6d. FR-111: GET /v1/admin/me with second session', transferred, 200);
  failed ||= firstSession.status !== 201 || secondSession.status !== 201 || signedOut.status !== 204;
  return failed ? 1 : 0;
}

export function main(
  argv: string[],
  runner: (args: string[]) => Promise<number> = runStaffDemo,
): Promise<void> {
  return runner(argv).then(
    (code) => {
      process.exitCode = code;
    },
    (error: unknown) => {
      process.stderr.write(formatCliFailure('Staff demo failed', error));
      process.exitCode = 1;
    },
  );
}

if (require.main === module) void main(process.argv.slice(2));
