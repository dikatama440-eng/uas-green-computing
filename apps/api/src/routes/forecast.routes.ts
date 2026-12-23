import { Router } from 'express';
import {
  generateForecast,
  getLatestForecast,
} from '../controllers/forecast.controller.js';
import { requireAuth } from '../middleware/auth.js';

export function createForecastRouter(): Router {
  const router = Router();

  router.use(requireAuth);
  router.post('/', generateForecast);
  router.get('/latest', getLatestForecast);

  return router;
}
