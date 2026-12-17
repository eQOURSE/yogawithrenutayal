import { Body, Controller, Get, HttpStatus, Post } from '@nestjs/common';
import { NestExpressApplication } from '@nestjs/platform-express';
import { createZodDto } from 'nestjs-zod';
import request from 'supertest';
import { z } from 'zod';
import { AppError } from '../../src/core/errors/app-error';
import { createTestApp } from '../support/create-test-app';
import { MemoryLogStream } from '../support/memory-log-stream';
import { PublicRoute } from '../../src/modules/access/access.decorators';

const ProbeSchema = z.object({
  name: z.string().min(1),
  phone: z.string().regex(/^\+91\d{10}$/),
});
class ProbeDto extends createZodDto(ProbeSchema) {}

/** Test-only routes that exercise the global pipe, filter and middleware. */
@Controller('test-probe')
class ProbeController {
  @Post('validated')
  @PublicRoute()
  validated(@Body() body: ProbeDto): { ok: true; name: string } {
    return { ok: true, name: body.name };
  }

  @Get('boom')
  @PublicRoute()
  boom(): never {
    throw new Error('secret internal detail');
  }

  @Get('app-error')
  @PublicRoute()
  appError(): never {
    throw new AppError('PROBE_CONFLICT', 'Probe conflict', HttpStatus.CONFLICT, { field: 'x' });
  }
}

describe('HTTP hardening, validation and errors (foundation)', () => {
  let app: NestExpressApplication;
  let logs: MemoryLogStream;
  const allowedOrigin = 'https://admin.test.example';

  beforeAll(async () => {
    ({ app, logs } = await createTestApp({ controllers: [ProbeController] }));
  });

  afterAll(async () => {
    await app.close();
  });

  describe('validation', () => {
    it('accepts a valid body', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/test-probe/validated')
        .send({ name: 'Asha', phone: '+919999999999' })
        .expect(201);
      expect(res.body).toEqual({ ok: true, name: 'Asha' });
    });

    it('returns the structured 400 error format without echoing input', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/test-probe/validated')
        .send({ name: '', phone: '98765-INVALID' })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_FAILED');
      expect(typeof res.body.error.message).toBe('string');
      const paths = (res.body.error.details as Array<{ path: string[] }>).map((d) => d.path.join('.'));
      expect(paths).toEqual(expect.arrayContaining(['name', 'phone']));
      expect(JSON.stringify(res.body)).not.toContain('98765-INVALID');
    });

    it('returns the error format for malformed JSON', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/test-probe/validated')
        .set('Content-Type', 'application/json')
        .send('{"name": "Asha",')
        .expect(400);
      expect(res.body.error.code).toBe('MALFORMED_REQUEST');
    });

    it('rejects bodies larger than the limit', async () => {
      const res = await request(app.getHttpServer())
        .post('/v1/test-probe/validated')
        .send({ name: 'x'.repeat(300 * 1024), phone: '+919999999999' })
        .expect(413);
      expect(res.body.error.code).toBe('PAYLOAD_TOO_LARGE');
    });
  });

  describe('errors', () => {
    it('maps AppError to its status and code', async () => {
      const res = await request(app.getHttpServer()).get('/v1/test-probe/app-error').expect(409);
      expect(res.body).toEqual({
        error: { code: 'PROBE_CONFLICT', message: 'Probe conflict', details: { field: 'x' } },
      });
    });

    it('hides internal error details', async () => {
      const res = await request(app.getHttpServer()).get('/v1/test-probe/boom').expect(500);
      expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Internal server error' } });
    });

    it('uses the error format for unknown routes', async () => {
      const res = await request(app.getHttpServer()).get('/v1/does-not-exist').expect(404);
      expect(res.body.error.code).toBe('NOT_FOUND');
    });
  });

  describe('headers', () => {
    it('sets security headers and hides the framework', async () => {
      const res = await request(app.getHttpServer()).get('/v1/health/live').expect(200);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
      expect(res.headers['x-powered-by']).toBeUndefined();
    });

    it('allows CORS only for configured admin origins', async () => {
      const ok = await request(app.getHttpServer()).get('/v1/health/live').set('Origin', allowedOrigin);
      expect(ok.headers['access-control-allow-origin']).toBe(allowedOrigin);
      expect(ok.headers['access-control-allow-credentials']).toBe('true');

      const denied = await request(app.getHttpServer())
        .get('/v1/health/live')
        .set('Origin', 'https://evil.example');
      expect(denied.headers['access-control-allow-origin']).toBeUndefined();
    });

    it('returns a request id and reuses a well-formed inbound one', async () => {
      const generated = await request(app.getHttpServer()).get('/v1/health/live');
      expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);

      const echoed = await request(app.getHttpServer())
        .get('/v1/health/live')
        .set('X-Request-Id', 'client-abc-123');
      expect(echoed.headers['x-request-id']).toBe('client-abc-123');

      const rejected = await request(app.getHttpServer())
        .get('/v1/health/live')
        .set('X-Request-Id', '<script>alert(1)</script>');
      expect(rejected.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    });
  });

  describe('request logs', () => {
    it('redacts credentials and never logs bodies', async () => {
      await request(app.getHttpServer())
        .post('/v1/test-probe/validated')
        .set('Authorization', 'Bearer session-SECRET-1')
        .set('X-Firebase-Token', 'firebase-SECRET-2')
        .set('X-CSRF-Token', 'csrf-SECRET-3')
        .set('Cookie', '__Host-staff_sid=cookie-SECRET-4')
        .send({ name: 'Asha', phone: '+919812345678' })
        .expect(201);

      const text = logs.text();
      expect(text).toContain('[Redacted]');
      expect(text).toContain('/v1/test-probe/validated');
      for (const secret of ['SECRET-1', 'SECRET-2', 'SECRET-3', 'SECRET-4', '9812345678']) {
        expect(text).not.toContain(secret);
      }
    });
  });
});
