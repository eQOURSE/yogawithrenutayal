import { createServer, type Server } from 'node:http';
import { runStaffDemo } from '../../scripts/dev/staff-demo';

describe('dev staff sign-in demo (FR-110, FR-111)', () => {
  let server: Server;
  let baseUrl: string;
  let signInCount = 0;
  let firstRevoked = false;

  beforeEach(async () => {
    signInCount = 0;
    firstRevoked = false;
    process.env.APP_ENV = 'test';
    process.env.DEV_STAFF_PASSWORD = 'test-password';
    server = createServer((request, response) => {
      const cookie = request.headers.cookie ?? '';
      if (request.method === 'POST' && request.url === '/v1/admin/auth/sessions') {
        const session = signInCount++ === 0 ? 'session-first' : `session-${signInCount}`;
        response.setHeader('Set-Cookie', `__Host-staff_sid=${session}; Path=/; Secure; HttpOnly`);
        response.setHeader('content-type', 'application/json');
        response.writeHead(201);
        response.end(JSON.stringify({ csrfToken: `csrf-${session}` }));
        return;
      }
      if (request.method === 'GET' && request.url === '/v1/admin/me') {
        response.writeHead(cookie.includes('session-first') && firstRevoked ? 401 : 200);
        response.end();
        return;
      }
      if (request.method === 'DELETE' && request.url === '/v1/admin/auth/sessions/current') {
        if (cookie.includes('session-first') && request.headers['x-csrf-token']) firstRevoked = true;
        response.writeHead(request.headers['x-csrf-token'] ? 204 : 403);
        response.end();
        return;
      }
      response.writeHead(404);
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server did not bind');
    baseUrl = `http://127.0.0.1:${address.port}`;
  });

  afterEach(async () => {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    delete process.env.APP_ENV;
    delete process.env.DEV_STAFF_PASSWORD;
  });

  it('prints six PASS lines and never prints sensitive values (FR-110, FR-111)', async () => {
    const lines: string[] = [];
    const result = await runStaffDemo(['--email', 'owner@example.test', '--base-url', baseUrl], {
      tokenSource: () => Promise.resolve('id-token-secret'),
      emit: (line: string) => lines.push(line),
    });
    expect(result).toBe(0);
    expect(lines).toHaveLength(6);
    expect(lines.every((line) => line.includes('PASS'))).toBe(true);
    expect(lines.join('\n')).not.toMatch(/id-token-secret|owner@example\.test|csrf-|session-/);
  });

  it('returns exit code 1 and prints FAIL when a step has the wrong status (FR-110)', async () => {
    server.close();
    server = createServer((_request, response) => {
      response.writeHead(500);
      response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('test server did not bind');
    const lines: string[] = [];
    const result = await runStaffDemo(
      ['--email', 'owner@example.test', '--base-url', `http://127.0.0.1:${address.port}`],
      {
        tokenSource: () => Promise.resolve('id-token-secret'),
        emit: (line: string) => lines.push(line),
      },
    );
    expect(result).toBe(1);
    expect(lines.some((line) => line.includes('FAIL'))).toBe(true);
    expect(lines.join('\n')).not.toMatch(/id-token-secret|owner@example\.test/);
  });
});
