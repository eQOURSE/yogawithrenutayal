import { z } from 'zod';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, relative, resolve } from 'node:path';

export const APP_ENVS = ['dev', 'staging', 'prod', 'test'] as const;
export type AppEnv = (typeof APP_ENVS)[number];

const commaList = z
  .string()
  .optional()
  .transform((value) =>
    (value ?? '')
      .split(',')
      .map((item) => item.trim())
      .filter((item) => item.length > 0),
  );

const originList = commaList.pipe(z.array(z.url({ protocol: /^https?$/ })));

function repositoryRoot(start: string): string {
  let current = resolve(start);
  while (true) {
    if (existsSync(resolve(current, '.git'))) return current;
    const parent = dirname(current);
    if (parent === current) return resolve(start);
    current = parent;
  }
}

export const configSchema = z
  .preprocess(
    (value) => {
      if (value && typeof value === 'object') {
        const input = value as Record<string, unknown>;
        if (input.APP_ENV === 'dev' || input.APP_ENV === 'test') {
          const port = typeof input.PORT === 'number' ? input.PORT : Number(input.PORT ?? 3000);
          return {
            ...input,
            STORAGE_DRIVER: input.STORAGE_DRIVER ?? 'local',
            STORAGE_PUBLIC_BASE_URL: input.STORAGE_PUBLIC_BASE_URL ?? `http://127.0.0.1:${port}`,
          };
        }
      }
      return value;
    },
    z.object({
      APP_ENV: z.enum(APP_ENVS),
      PORT: z.coerce.number().int().min(0).max(65535).default(3000),
      LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
      /** Secret. Atlas connection string; must target a replica set (transactions). */
      MONGODB_URI: z.string().regex(/^mongodb(\+srv)?:\/\//),
      MONGODB_DB: z
        .string()
        .min(1)
        .regex(/^[A-Za-z0-9_-]+$/),
      FIREBASE_PROJECT_ID: z.string().min(1),
      YOUTUBE_API_KEY: z.preprocess(
        (value) => (value === '' ? undefined : value),
        z.string().min(1).optional(),
      ),
      FIREBASE_CREDENTIALS_JSON: z.preprocess(
        (value) => (value === '' ? undefined : value),
        z.string().min(1).optional(),
      ),
      FIREBASE_AUTH_EMULATOR_HOST: z.preprocess(
        (value) => (value === '' ? undefined : value),
        z
          .string()
          .regex(/^[^:\s]+:\d+$/)
          .optional(),
      ),
      AUTH_FRESHNESS_SECONDS: z.coerce.number().int().min(60).max(600).default(300),
      STAFF_CSRF_SECRET: z.string().min(32),
      /** Admin web panel origins allowed by CORS. Mobile apps do not use CORS. */
      ADMIN_ORIGINS: originList,
      /** How long the driver waits for a usable server before failing an operation. */
      MONGODB_SERVER_SELECTION_TIMEOUT_MS: z.coerce.number().int().min(100).max(60_000).default(5000),
      /** Number of trusted reverse-proxy hops in front of the API (for client IPs). */
      TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
      JOBS_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
      JOBS_POLL_INTERVAL_MS: z.coerce.number().int().min(100).max(60_000).default(1000),
      JOBS_LEASE_MS: z.coerce.number().int().min(5000).max(3_600_000).default(60_000),
      JOBS_BACKOFF_BASE_MS: z.coerce.number().int().min(1000).max(3_600_000).default(30_000),
      JOBS_BACKOFF_MAX_MS: z.coerce.number().int().default(3_600_000),
      JOBS_SHUTDOWN_GRACE_MS: z.coerce.number().int().min(0).max(120_000).default(25_000),
      DEV_ENTITLE_ALL_STUDENTS: z
        .enum(['true', 'false'])
        .default('false')
        .transform((value) => value === 'true'),
      JOBS_AUTOSTART: z
        .enum(['true', 'false'])
        .default('true')
        .transform((value) => value === 'true'),
      STORAGE_DRIVER: z.enum(['local', 's3']).optional(),
      S3_BUCKET: z.string().min(3).optional(),
      S3_REGION: z.string().min(1).optional(),
      LOCAL_STORAGE_ROOT: z.string().optional(),
      STORAGE_SIGNING_SECRET: z.string().optional(),
      STORAGE_PUBLIC_BASE_URL: z.string().url().optional(),
    }),
  )
  .superRefine((config, ctx) => {
    if (config.DEV_ENTITLE_ALL_STUDENTS && config.APP_ENV !== 'dev' && config.APP_ENV !== 'test') {
      ctx.addIssue({
        code: 'custom',
        path: ['DEV_ENTITLE_ALL_STUDENTS'],
        message: 'is only allowed in dev and test',
      });
    }
    if (config.JOBS_BACKOFF_MAX_MS < config.JOBS_BACKOFF_BASE_MS) {
      ctx.addIssue({
        code: 'custom',
        path: ['JOBS_BACKOFF_MAX_MS'],
        message: 'must be at least JOBS_BACKOFF_BASE_MS',
      });
    }
    if (config.APP_ENV === 'staging' || config.APP_ENV === 'prod') {
      const origins = config.ADMIN_ORIGINS;
      if (origins.length === 0 || origins.some((origin) => !origin.startsWith('https://'))) {
        ctx.addIssue({
          code: 'custom',
          path: ['ADMIN_ORIGINS'],
          message: 'must list at least one https origin in staging and prod',
        });
      }
      if (!config.FIREBASE_CREDENTIALS_JSON) {
        ctx.addIssue({
          code: 'custom',
          path: ['FIREBASE_CREDENTIALS_JSON'],
          message: 'is required in staging and prod',
        });
      }
      if (config.FIREBASE_AUTH_EMULATOR_HOST) {
        ctx.addIssue({
          code: 'custom',
          path: ['FIREBASE_AUTH_EMULATOR_HOST'],
          message: 'is not allowed in staging and prod',
        });
      }
    }
    if (config.FIREBASE_CREDENTIALS_JSON) {
      try {
        const credentials = JSON.parse(config.FIREBASE_CREDENTIALS_JSON) as Record<string, unknown>;
        if (
          typeof credentials.project_id !== 'string' ||
          typeof credentials.client_email !== 'string' ||
          typeof credentials.private_key !== 'string'
        ) {
          ctx.addIssue({
            code: 'custom',
            path: ['FIREBASE_CREDENTIALS_JSON'],
            message: 'must contain project_id, client_email and private_key',
          });
        } else if (credentials.project_id !== config.FIREBASE_PROJECT_ID) {
          ctx.addIssue({
            code: 'custom',
            path: ['FIREBASE_CREDENTIALS_JSON'],
            message: 'project_id must match FIREBASE_PROJECT_ID',
          });
        }
      } catch {
        ctx.addIssue({ code: 'custom', path: ['FIREBASE_CREDENTIALS_JSON'], message: 'must be valid JSON' });
      }
    }
    if (config.STORAGE_DRIVER === 'local') {
      if (config.APP_ENV !== 'dev' && config.APP_ENV !== 'test') {
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_DRIVER'],
          message: 'local is only allowed in dev and test',
        });
      }
      if (!config.LOCAL_STORAGE_ROOT || !isAbsolute(config.LOCAL_STORAGE_ROOT)) {
        ctx.addIssue({ code: 'custom', path: ['LOCAL_STORAGE_ROOT'], message: 'must be an absolute path' });
      } else {
        const root = resolve(config.LOCAL_STORAGE_ROOT);
        const repo = repositoryRoot(__dirname);
        const fromRepo = relative(repo, root);
        if (fromRepo === '' || (!fromRepo.startsWith('..') && !isAbsolute(fromRepo))) {
          ctx.addIssue({
            code: 'custom',
            path: ['LOCAL_STORAGE_ROOT'],
            message: 'must be outside the repository',
          });
        }
      }
      if (!config.STORAGE_SIGNING_SECRET || config.STORAGE_SIGNING_SECRET.length < 32) {
        ctx.addIssue({
          code: 'custom',
          path: ['STORAGE_SIGNING_SECRET'],
          message: 'must be at least 32 characters',
        });
      }
      if (!config.STORAGE_PUBLIC_BASE_URL) {
        ctx.addIssue({ code: 'custom', path: ['STORAGE_PUBLIC_BASE_URL'], message: 'is required' });
      }
    }
    if ((config.APP_ENV === 'staging' || config.APP_ENV === 'prod') && !config.STORAGE_DRIVER) {
      ctx.addIssue({ code: 'custom', path: ['STORAGE_DRIVER'], message: 'is required' });
    }
  });

export type AppConfig = Omit<z.output<typeof configSchema>, 'STORAGE_DRIVER'> & {
  STORAGE_DRIVER?: 'local' | 's3';
};

/** Raised when the environment is invalid. Lists keys and reasons, never values. */
export class ConfigValidationError extends Error {
  constructor(readonly problems: string[]) {
    super(`Invalid configuration: ${problems.join('; ')}`);
    this.name = 'ConfigValidationError';
  }
}

export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const result = configSchema.safeParse(env);
  if (result.success) return result.data;
  const problems = result.error.issues.map((issue) => {
    const key = issue.path.join('.') || '(root)';
    const missing = typeof issue.path[0] === 'string' && env[issue.path[0]] === undefined;
    // zod messages describe the expectation, not the input (reportInput is off).
    return `${key}: ${missing ? 'is required' : issue.message}`;
  });
  throw new ConfigValidationError(problems);
}
