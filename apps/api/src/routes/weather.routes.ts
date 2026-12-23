import { Router } from 'express';
import { getWeatherStatus, syncWeather } from '../controllers/weather.controller.js';
import { requireAuth } from '../middleware/auth.js';
import { createRateLimiter } from '../middleware/rateLimit.js';

export function createWeatherRouter(): Router {
  const router = Router();

  const syncLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 15,
    keyByUser: true,
    message: 'Terlalu banyak permintaan sinkronisasi cuaca. Silakan tunggu sebentar.',
  });

  router.use(requireAuth);
  router.get('/', getWeatherStatus);
  router.post('/sync', syncLimiter, syncWeather);

  return router;
}
