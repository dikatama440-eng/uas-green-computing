import { Router } from 'express';
import {
  getAiQuotaStatus,
  postChat,
  postRecommendations,
} from '../controllers/ai.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createAiRouter(): Router {
  const router = Router();

  const aiLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    keyByUser: true,
    message: 'Terlalu banyak permintaan ke asisten AI. Silakan tunggu sebentar.',
  });

  router.use(requireAuth);
  router.get('/status', getAiQuotaStatus);
  router.post('/recommendations', aiLimiter, postRecommendations);
  router.post('/chat', aiLimiter, postChat);

  return router;
}
