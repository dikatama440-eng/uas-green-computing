import fs from 'node:fs';
import knex, { type Knex } from 'knex';
import type { SslOptions } from 'mysql2';
import { env } from './env.js';

interface ParsedMysqlConfig {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
  ssl?: SslOptions;
}

export function parseMysqlConnection(databaseUrl: string): ParsedMysqlConfig {
  const url = new URL(databaseUrl);
  const database = url.pathname.replace(/^\//, '');
  if (!database) {
    throw new Error('DATABASE_URL harus menyertakan nama database.');
  }

  let ssl: SslOptions | undefined;
  if (env.DATABASE_SSL) {
    ssl = {
      minVersion: 'TLSv1.2',
      rejectUnauthorized: env.DATABASE_SSL_REJECT_UNAUTHORIZED,
    };
    if (env.DATABASE_SSL_CA) {
      ssl.ca = fs.existsSync(env.DATABASE_SSL_CA)
        ? fs.readFileSync(env.DATABASE_SSL_CA, 'utf8')
        : env.DATABASE_SSL_CA;
    }
  }

  return {
    host: url.hostname,
    port: url.port ? Number(url.port) : 3306,
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database,
    ...(ssl ? { ssl } : {}),
  };
}

export function createKnexInstance(): Knex {
  const conn = parseMysqlConnection(env.DATABASE_URL);
  return knex({
    client: 'mysql2',
    connection: {
      host: conn.host,
      port: conn.port,
      user: conn.user,
      password: conn.password,
      database: conn.database,
      dateStrings: true,
      timezone: 'Z',
      ...(conn.ssl ? { ssl: conn.ssl } : {}),
    },
    pool: {
      min: 1,
      max: 10,
    },
  });
}

export const db = createKnexInstance();

export async function checkDatabaseHealth(): Promise<boolean> {
  await db.raw('SELECT 1 AS ok');
  return true;
}

export async function closeDb(): Promise<void> {
  await db.destroy();
}
