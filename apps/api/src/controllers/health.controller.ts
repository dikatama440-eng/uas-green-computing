import type { Request, Response } from 'express';
import { checkDatabaseHealth } from '../config/db.js';
import { logger } from '../config/logger.js';
import { sendError, sendOk } from '../utils/response.js';

export async function getHealth(_req: Request, res: Response): Promise<void> {
  try {
    await checkDatabaseHealth();
    sendOk(res, {
      status: 'ok',
      database: 'connected',
      uptimeSeconds: Math.floor(process.uptime()),
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logger.error(
      { errorName: err instanceof Error ? err.name : 'UnknownError' },
      'Health check database gagal',
    );
    sendError(res, 503, 'DATABASE_UNAVAILABLE', 'Database tidak dapat dijangkau.');
  }
}
