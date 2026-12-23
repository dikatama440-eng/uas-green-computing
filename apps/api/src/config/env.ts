import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import { z } from 'zod';

const currentDir = path.dirname(fileURLToPath(import.meta.url));
const candidateEnvPaths = [
  path.resolve(currentDir, '..', '..', '.env'),
  path.resolve(currentDir, '..', '..', '..', '.env'),
  path.resolve(process.cwd(), '.env'),
];
const envFilePath = candidateEnvPaths.find((p) => fs.existsSync(p));

if (envFilePath) {
  dotenv.config({ path: envFilePath, override: false });
}

const booleanStringSchema = z
  .enum(['true', 'false'])
  .default('false')
  .transform((val) => val === 'true');

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z
    .string()
    .trim()
    .min(1, 'DATABASE_URL wajib diisi.')
    .refine((val) => val.startsWith('mysql://'), {
      message: 'DATABASE_URL harus menggunakan skema mysql://.',
    }),
  DATABASE_SSL: booleanStringSchema,
  DATABASE_SSL_REJECT_UNAUTHORIZED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((val) => val === 'true'),
  DATABASE_SSL_CA: z.string().trim().optional(),
  JWT_SECRET: z
    .string()
    .min(32, 'JWT_SECRET wajib diisi minimal 32 karakter.')
    .refine(
      (val) =>
        process.env['NODE_ENV'] !== 'production' ||
        !val.includes('ganti_dengan_string_acak'),
      {
        message: 'JWT_SECRET tidak boleh memakai nilai contoh di produksi.',
      },
    ),
  GROQ_API_KEY: z.string().trim().optional().default(''),
  GROQ_MODEL: z.string().trim().min(1).default('openai/gpt-oss-20b'),
  WEB_ORIGIN: z
    .url('WEB_ORIGIN harus berupa URL yang valid.')
    .transform((val) => val.replace(/\/+$/, '')),
  TRUST_PROXY: z.string().trim().default('false'),
});

export type AppEnv = z.infer<typeof envSchema>;

function parseTrustProxy(value: string): boolean | number | string {
  if (value === 'false' || value === '') return false;
  if (value === 'true') return true;
  if (/^\d+$/.test(value)) return Number(value);
  return value;
}

export function loadEnv(rawEnv: NodeJS.ProcessEnv = process.env): AppEnv & {
  trustProxyValue: boolean | number | string;
} {
  const parsed = envSchema.safeParse(rawEnv);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Konfigurasi environment tidak valid: ${details}`);
  }

  return {
    ...parsed.data,
    trustProxyValue: parseTrustProxy(parsed.data.TRUST_PROXY),
  };
}

export const env = loadEnv();
