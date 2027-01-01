import { loadLocalEnvFile } from '../../src/core/config/load-local-env';
import { parseCliArgs } from '../../src/cli/cli-args';
import { formatCliFailure } from '../../src/cli/cli-error';

type FirebaseResponse = { idToken?: string; localId?: string; email?: string; error?: { message?: string } };
const base = 'https://identitytoolkit.googleapis.com/v1';

export async function callFirebase(
  path: string,
  body: Record<string, unknown>,
  fetchImpl: typeof fetch = fetch,
): Promise<FirebaseResponse> {
  const key = process.env.FIREBASE_WEB_API_KEY;
  if (!key) throw new Error('FIREBASE_WEB_API_KEY is required');
  const response = await fetchImpl(`${base}/${path}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as FirebaseResponse;
  if (!response.ok) throw new Error(data.error?.message ?? 'Firebase request failed');
  return data;
}

export async function getStaffIdToken(
  email: string,
  password: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const signed = await callFirebase(
    'accounts:signInWithPassword',
    {
      email,
      password,
      returnSecureToken: true,
    },
    fetchImpl,
  );
  if (!signed.idToken) throw new Error('Firebase did not return an ID token');
  return signed.idToken;
}

export async function main(argv: string[]): Promise<void> {
  const parsed = parseCliArgs(argv, {
    script: 'dev:staff-token',
    required: ['email'],
    booleanFlags: ['send-reset', 'send-verify'],
    hintFlag: 'email',
    usage: "Usage: npm run dev:staff-token '--' --email <email> [--send-reset|--send-verify]",
  });
  const email = parsed.email as string;
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test')
    throw new Error('Dev helper is allowed only in dev or test');
  const password = process.env.DEV_STAFF_PASSWORD;
  if (parsed['send-reset'] === true) {
    await callFirebase('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email });
    process.stderr.write('Password reset email requested\n');
    return;
  }
  if (parsed['send-verify'] === true) {
    if (!password) throw new Error('DEV_STAFF_PASSWORD is required for verification email');
    const idToken = await getStaffIdToken(email, password);
    await callFirebase('accounts:sendOobCode', { requestType: 'VERIFY_EMAIL', idToken });
    process.stderr.write('Verification email requested\n');
    return;
  }
  if (!password) throw new Error('DEV_STAFF_PASSWORD is required');
  const idToken = await getStaffIdToken(email, password);
  process.stdout.write(`${idToken}\n`);
}

if (require.main === module)
  main(process.argv.slice(2)).catch((error: unknown) => {
    process.stderr.write(formatCliFailure('Dev helper failed', error));
    process.exitCode = 1;
  });
