import type { LoggerOptions } from 'pino';

export const REDACTED = '[Redacted]';

/**
 * Field names that may carry PII or credentials (AGENTS.md §5). Matched at the top
 * level and up to three levels deep. Add new names here rather than at call sites.
 */
export const SENSITIVE_KEYS = [
  // identity
  'phone',
  'phoneNumber',
  'phone_number',
  'mobile',
  'email',
  // credentials
  'password',
  'otp',
  'token',
  'idToken',
  'sessionToken',
  'fullName',
  'dateOfBirth',
  'deviceName',
  'deviceId',
  'refreshToken',
  'accessToken',
  'csrfToken',
  'reauthToken',
  'authorization',
  'cookie',
  'cookies',
  'signedCookies',
  'privateKey',
  'private_key',
  'client_email',
  'FIREBASE_CREDENTIALS_JSON',
  'STAFF_CSRF_SECRET',
  // chat content
  'text',
  'body',
  // payment payloads
  'CHECKSUMHASH',
  'checksum',
  'txnToken',
  'paymentPayload',
];

const CREDENTIAL_HEADERS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-firebase-token"]',
  'req.headers["x-csrf-token"]',
  'req.headers["x-reauth-token"]',
  'res.headers["set-cookie"]',
];

function deepPaths(key: string): string[] {
  const k = /^[A-Za-z_$][\w$]*$/.test(key) ? key : `["${key}"]`;
  const join = (prefix: string): string => (k.startsWith('[') ? `${prefix}${k}` : `${prefix}.${k}`);
  return [k, join('*'), join('*.*'), join('*.*.*')];
}

export const REDACT_PATHS: string[] = [...CREDENTIAL_HEADERS, ...SENSITIVE_KEYS.flatMap(deepPaths)];

export function buildPinoOptions(level: string): LoggerOptions {
  return {
    level,
    redact: { paths: REDACT_PATHS, censor: REDACTED },
    base: undefined,
    messageKey: 'msg',
  };
}
