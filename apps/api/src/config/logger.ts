import pino from 'pino';
import { env } from './env.js';

export const logger = pino({
  level:
    process.env['LOG_LEVEL'] ??
    (env.NODE_ENV === 'test' ? 'silent' : env.NODE_ENV === 'production' ? 'info' : 'debug'),
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.password_hash',
      '*.passwordHash',
      '*.token',
      '*.jwt',
      '*.apiKey',
      '*.GROQ_API_KEY',
      '*.JWT_SECRET',
      '*.DATABASE_URL',
      '*.messages',
      'req.body.message',
      'chatMessage',
    ],
    censor: '[REDACTED]',
  },
  base: {
    service: 'solarsmart-api',
    env: env.NODE_ENV,
  },
});
