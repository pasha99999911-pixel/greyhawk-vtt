import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { z } from 'zod';

if (!process.env.DATABASE_URL) {
  const here = dirname(fileURLToPath(import.meta.url));
  const rootEnv = resolve(here, '../../../.env');
  if (existsSync(rootEnv) && typeof process.loadEnvFile === 'function') {
    process.loadEnvFile(rootEnv);
  }
}

const EnvSchema = z.object({
  DATABASE_URL: z.string().min(1),
  API_PORT: z.coerce.number().default(3001),
  COOKIE_SECRET: z.string().min(16),
  DM_PASSWORD: z.string().min(1),
  UPLOAD_DIR: z.string().default('./data/uploads'),
  CLIENT_ORIGIN: z.string().default('http://localhost:5173')
});

export const env = EnvSchema.parse(process.env);

const EXTRA_ALLOWED_ORIGINS = new Set(
  env.CLIENT_ORIGIN.split(',')
    .map((s) => s.trim())
    .filter(Boolean)
);

export function isAllowedOrigin(origin: string | undefined): boolean {
  if (!origin) return true;
  if (EXTRA_ALLOWED_ORIGINS.has(origin)) return true;
  if (/^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin)) return true;
  if (/^https:\/\/[a-z0-9.-]+\.(trycloudflare\.com|lhr\.life|localhost\.run|serveo\.net|serveousercontent\.com|tunnl\.gg|loca\.lt)$/i.test(origin)) {
    return true;
  }
  return false;
}
