import { loadLocalEnvFile } from '../../src/core/config/load-local-env';

type FirebaseResponse = { idToken?: string; localId?: string; email?: string; error?: { message?: string } };
const base = 'https://identitytoolkit.googleapis.com/v1';

async function call(path: string, body: Record<string, unknown>): Promise<FirebaseResponse> {
  const key = process.env.FIREBASE_WEB_API_KEY;
  if (!key) throw new Error('FIREBASE_WEB_API_KEY is required');
  const response = await fetch(`${base}/${path}?key=${encodeURIComponent(key)}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
  const data = (await response.json()) as FirebaseResponse;
  if (!response.ok) throw new Error(data.error?.message ?? 'Firebase request failed');
  return data;
}

async function main(argv: string[]) {
  loadLocalEnvFile();
  if (process.env.APP_ENV !== 'dev' && process.env.APP_ENV !== 'test')
    throw new Error('Dev helper is allowed only in dev or test');
  const emailIndex = argv.indexOf('--email');
  const email = emailIndex >= 0 ? argv[emailIndex + 1] : undefined;
  if (!email)
    throw new Error('Usage: npm run dev:staff-token -- --email <email> [--send-reset|--send-verify]');
  const password = process.env.DEV_STAFF_PASSWORD;
  if (argv.includes('--send-reset')) {
    await call('accounts:sendOobCode', { requestType: 'PASSWORD_RESET', email });
    process.stdout.write('Password reset email requested\n');
    return;
  }
  if (argv.includes('--send-verify')) {
    if (!password) throw new Error('DEV_STAFF_PASSWORD is required for verification email');
    const signed = await call('accounts:signInWithPassword', { email, password, returnSecureToken: true });
    await call('accounts:sendOobCode', { requestType: 'VERIFY_EMAIL', idToken: signed.idToken });
    process.stdout.write('Verification email requested\n');
    return;
  }
  if (!password) throw new Error('DEV_STAFF_PASSWORD is required');
  const signed = await call('accounts:signInWithPassword', { email, password, returnSecureToken: true });
  process.stdout.write(`${signed.idToken ?? ''}\nToken expires in 1 hour; dev only.\n`);
}

main(process.argv.slice(2)).catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Dev helper failed'}\n`);
  process.exitCode = 1;
});
