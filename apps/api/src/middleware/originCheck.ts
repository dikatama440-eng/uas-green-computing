import type { NextFunction, Request, Response } from 'express';
import { env } from '../config/env.js';
import { sendError } from '../utils/response.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

function extractRefererOrigin(referer: string | undefined): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).origin;
  } catch {
    return null;
  }
}

export function originCheck(req: Request, res: Response, next: NextFunction): void {
  if (SAFE_METHODS.has(req.method.toUpperCase())) {
    next();
    return;
  }

  const originHeader = req.get('origin');
  const requestOrigin = originHeader ?? extractRefererOrigin(req.get('referer'));

  if (!requestOrigin || requestOrigin !== env.WEB_ORIGIN) {
    sendError(res, 403, 'INVALID_ORIGIN', 'Permintaan ditolak karena origin tidak valid.');
    return;
  }

  next();
}
