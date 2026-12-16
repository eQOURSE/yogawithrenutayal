import { randomBytes } from 'node:crypto';
import pino from 'pino';
import { MemoryLogStream } from '../../../test/support/memory-log-stream';
import { buildPinoOptions, REDACTED } from './redaction';

function logWith(obj: Record<string, unknown>): string {
  const stream = new MemoryLogStream();
  const logger = pino(buildPinoOptions('info'), stream);
  logger.info(obj, 'probe');
  return stream.text();
}

describe('log redaction (AGENTS.md §5: no PII in logs)', () => {
  it.each([
    ['phone', { phone: '+919876543210' }],
    ['phoneNumber nested', { account: { phoneNumber: '+919876543210' } }],
    ['firebase phone_number claim', { decoded: { phone_number: '+919876543210' } }],
    ['session token', { sessionToken: 'sess_9876543210abcdef' }],
    ['id token', { auth: { idToken: 'eyJhbGciOiJSUzI1NiJ9.9876543210' } }],
    ['chat text', { message: { text: 'my knee hurts 9876543210' } }],
    ['paytm checksum', { webhook: { CHECKSUMHASH: 'y5Tn02QKOQ9876543210' } }],
    ['signed cookies', { playback: { cookies: { 'CloudFront-Signature': 'sig9876543210' } } }],
    ['Firebase credentials', { firebase: { FIREBASE_CREDENTIALS_JSON: 'secret-json-9876543210' } }],
    ['private key', { credentials: { private_key: randomBytes(32).toString('base64url') } }],
    ['client email', { credentials: { client_email: 'staff-9876543210@example.test' } }],
    ['reauth token', { auth: { reauthToken: 'reauth-9876543210' } }],
    ['full name', { fullName: 'Student Name 9876543210' }],
    ['date of birth', { dateOfBirth: '2000-01-01-9876543210' }],
    ['device name', { deviceName: 'Pixel 9876543210' }],
    ['device id', { deviceId: 'device-9876543210' }],
  ])('redacts %s', (_label, obj) => {
    const out = logWith(obj);
    expect(out).toContain(REDACTED);
    const sensitiveValue =
      _label === 'private key'
        ? (obj as { credentials: { private_key: string } }).credentials.private_key
        : '9876543210';
    expect(out).not.toContain(sensitiveValue);
  });

  it('redacts credential headers on serialized requests', () => {
    const out = logWith({
      req: {
        headers: {
          authorization: 'Bearer secret-session-9876543210',
          cookie: '__Host-staff_sid=secret-cookie-9876543210',
          'x-firebase-token': 'firebase-9876543210',
          'x-csrf-token': 'csrf-9876543210',
          'x-reauth-token': 'reauth-9876543210',
        },
      },
      res: { headers: { 'set-cookie': '__Host-staff_sid=secret-9876543210' } },
    });
    expect(out).not.toContain('9876543210');
  });

  it('keeps non-sensitive fields', () => {
    const out = logWith({ requestId: 'req-1', route: '/v1/health/live' });
    expect(out).toContain('req-1');
    expect(out).toContain('/v1/health/live');
  });
});
