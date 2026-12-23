import { Router } from 'express';
import { getGreenMetrics } from '../controllers/green.controller.js';
import { requireAuth } from '../middleware/auth.js';

export function createGreenRouter(): Router {
  const router = Router();

  router.use(requireAuth);
  router.get('/metrics', getGreenMetrics);

  return router;
}
