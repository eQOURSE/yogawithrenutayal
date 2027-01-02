import { existsSync } from 'node:fs';
import path from 'node:path';

/**
 * Loads backend/.env for local development only. Deployed images never contain a
 * .env file (see .dockerignore); they receive configuration from the environment.
 */
export function loadLocalEnvFile(cwd: string = process.cwd()): void {
  const file = path.join(cwd, '.env');
  if (existsSync(file)) process.loadEnvFile(file);
}
