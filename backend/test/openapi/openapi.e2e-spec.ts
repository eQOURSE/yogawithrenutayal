import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { INestApplication } from '@nestjs/common';
import type { OpenAPIObject, ResponseObject } from '@nestjs/swagger';
import { version } from '../../package.json';
import { createTestApp } from '../support/create-test-app';

function loadOpenApi() {
  return jest.requireActual<{
    buildOpenApiDocument(app: INestApplication): OpenAPIObject;
    serializeOpenApi(document: OpenAPIObject): string;
  }>('../../src/app/openapi');
}

describe('OpenAPI contract (foundation)', () => {
  let app: INestApplication;
  let dropDatabase: () => Promise<void>;
  const build = () => loadOpenApi().buildOpenApiDocument(app);

  beforeAll(async () => {
    ({ app, dropDatabase } = await createTestApp());
  });

  afterAll(async () => {
    await app?.close();
    await dropDatabase?.();
  });

  it('uses OpenAPI 3 and the API title and package version', () => {
    const document = build();
    expect(document.openapi).toMatch(/^3\./);
    expect(document.info).toMatchObject({ title: 'Yoga With Renu Tayal API', version });
  });

  it('documents the versioned health endpoints and the liveness response fields', () => {
    const document = build();
    const live = document.paths['/v1/health/live']?.get;
    const response = live?.responses['200'] as ResponseObject;
    const schema = response?.content?.['application/json']?.schema;
    const resolved =
      schema && '$ref' in schema
        ? document.components?.schemas?.[schema.$ref.split('/').pop() ?? '']
        : schema;

    expect(resolved).toMatchObject({
      properties: { status: expect.any(Object), serverTime: expect.any(Object) },
    });
    expect(document.paths['/v1/health/ready']?.get).toBeDefined();
  });

  it('declares exactly the student and staff security schemes', () => {
    expect(build().components?.securitySchemes).toEqual({
      'student-session': { type: 'http', scheme: 'bearer' },
      'firebase-id-token': { type: 'apiKey', in: 'header', name: 'X-Firebase-Token' },
      'staff-session': { type: 'apiKey', in: 'cookie', name: '__Host-staff_sid' },
      'csrf-token': { type: 'apiKey', in: 'header', name: 'X-CSRF-Token' },
      'reauth-token': { type: 'apiKey', in: 'header', name: 'X-Reauth-Token' },
    });
  });

  it('documents the shared error response schema and readiness 503 response', () => {
    const document = build();
    const errorSchema = document.components?.schemas?.ErrorResponse as {
      properties?: { error?: { properties?: Record<string, { type?: string }> } };
    };
    const ready503 = document.paths['/v1/health/ready']?.get?.responses['503'] as ResponseObject;
    const responseSchema = ready503?.content?.['application/json']?.schema;

    expect(errorSchema?.properties?.error?.properties).toMatchObject({
      code: { type: 'string' },
      message: { type: 'string' },
    });
    expect(responseSchema).toEqual({ $ref: '#/components/schemas/ErrorResponse' });
  });

  it('documents staff session errors on protected admin routes (FR-110)', () => {
    const document = build();
    expect(document.paths['/v1/admin/me']?.get?.responses['401']).toBeDefined();
    expect(document.paths['/v1/admin/auth/sessions/current']?.delete?.responses['401']).toBeDefined();
    expect(document.paths['/v1/admin/auth/sessions/current']?.delete?.responses['403']).toBeDefined();
  });

  it('includes only versioned routes and excludes test probes', () => {
    const paths = Object.keys(build().paths);
    expect(paths.length).toBeGreaterThan(0);
    for (const route of paths) {
      expect(route).toMatch(/^\/v1\//);
      expect(route).not.toContain('test-probe');
    }
  });

  it('matches the committed OpenAPI file byte for byte', () => {
    const filename = path.resolve(__dirname, '../../../docs/api/openapi.json');
    const hint = 'OpenAPI contract is missing or out of date. From backend, run npm run openapi:export.';
    if (!existsSync(filename)) throw new Error(hint);
    const { buildOpenApiDocument, serializeOpenApi } = loadOpenApi();
    if (serializeOpenApi(buildOpenApiDocument(app)) !== readFileSync(filename, 'utf8')) throw new Error(hint);
  });
});
