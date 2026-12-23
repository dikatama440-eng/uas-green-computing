import { ipKeyGenerator, rateLimit, type RateLimitRequestHandler } from 'express-rate-limit';
import type { Request, Response } from 'express';
import { sendError } from '../utils/response.js';

export function createRateLimiter(options: {
  windowMs: number;
  limit: number;
  message: string;
  keyByUser?: boolean;
}): RateLimitRequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req: Request): string => {
      if (options.keyByUser && req.authUser) {
        return `user:${req.authUser.id}`;
      }
      return ipKeyGenerator(req.ip ?? '127.0.0.1');
    },
    handler: (_req: Request, res: Response) => {
      sendError(res, 429, 'RATE_LIMITED', options.message);
    },
  });
}
