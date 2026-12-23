import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { AppError, sendError } from '../utils/response.js';

export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (res.headersSent) {
    return;
  }

  if (err instanceof AppError) {
    sendError(res, err.statusCode, err.code, err.message);
    return;
  }

  if (err instanceof ZodError) {
    const message = err.issues
      .map((issue) => issue.message)
      .filter(Boolean)
      .join('; ');
    sendError(res, 400, 'VALIDATION_ERROR', message || 'Data input tidak valid.');
    return;
  }

  const statusFromErr =
    typeof err === 'object' && err !== null && 'status' in err
      ? (err as { status?: unknown }).status
      : undefined;

  if (err instanceof SyntaxError && statusFromErr === 400) {
    sendError(res, 400, 'INVALID_JSON', 'Format JSON tidak valid.');
    return;
  }

  const entityTooLarge =
    typeof err === 'object' &&
    err !== null &&
    'type' in err &&
    (err as { type?: unknown }).type === 'entity.too.large';

  if (entityTooLarge) {
    sendError(res, 413, 'PAYLOAD_TOO_LARGE', 'Ukuran payload melebihi batas maksimal 1 MB.');
    return;
  }

  logger.error(
    {
      method: req.method,
      path: req.path,
      errorName: err instanceof Error ? err.name : 'UnknownError',
      errorMessage:
        env.NODE_ENV === 'production'
          ? 'Internal server error'
          : err instanceof Error
            ? err.message
            : String(err),
    },
    'Unhandled request error',
  );

  sendError(
    res,
    500,
    'INTERNAL_ERROR',
    'Terjadi kesalahan pada server. Silakan coba lagi nanti.',
  );
}
