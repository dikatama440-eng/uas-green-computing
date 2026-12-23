import type { NextFunction, Request, Response } from 'express';
import {
  getAuthenticatedUser,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from '../services/auth.service.js';
import type { SafeUser } from '../repositories/user.repository.js';
import { sendError } from '../utils/response.js';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      authUser?: SafeUser;
    }
  }
}

export async function requireAuth(
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const cookies = req.cookies as Record<string, unknown> | undefined;
  const rawToken = cookies?.[SESSION_COOKIE_NAME];

  if (typeof rawToken !== 'string' || rawToken.length === 0) {
    sendError(res, 401, 'UNAUTHORIZED', 'Silakan masuk terlebih dahulu.');
    return;
  }

  const userId = verifySessionToken(rawToken);
  if (!userId) {
    sendError(res, 401, 'UNAUTHORIZED', 'Sesi tidak valid atau sudah berakhir.');
    return;
  }

  const user = await getAuthenticatedUser(userId);
  if (!user) {
    sendError(res, 401, 'UNAUTHORIZED', 'Akun tidak ditemukan atau sudah tidak aktif.');
    return;
  }

  req.authUser = user;
  next();
}
