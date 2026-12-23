import { Router } from 'express';
import { login, logout, me, register } from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createAuthRouter(): Router {
  const router = Router();

  const registerLimiter = createRateLimiter({
    windowMs: 60 * 60 * 1000,
    limit: 20,
    message: 'Terlalu banyak percobaan pendaftaran. Silakan coba lagi nanti.',
  });

  const loginLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    message: 'Terlalu banyak percobaan masuk. Silakan coba lagi dalam beberapa menit.',
  });

  router.post('/register', registerLimiter, register);
  router.post('/login', loginLimiter, login);
  router.post('/logout', logout);
  router.get('/me', requireAuth, me);

  return router;
}
