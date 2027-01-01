import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { version } from '../../package.json';

export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('Yoga With Renu Tayal API')
    .setVersion(version)
    .setDescription('Student routes are under /v1 and staff routes are under /v1/admin.')
    .addSecurity('student-session', { type: 'http', scheme: 'bearer' })
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Firebase-Token' }, 'firebase-id-token')
    .addCookieAuth('__Host-staff_sid', { type: 'apiKey' }, 'staff-session')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-CSRF-Token' }, 'csrf-token')
    .addApiKey({ type: 'apiKey', in: 'header', name: 'X-Reauth-Token' }, 'reauth-token')
    .build();

  return cleanupOpenApiDoc(SwaggerModule.createDocument(app, config));
}

export function serializeOpenApi(document: OpenAPIObject): string {
  return JSON.stringify(document, null, 2) + '\n';
}
