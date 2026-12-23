import { Router } from 'express';
import {
  getInstallation,
  updateInstallation,
} from '../controllers/installation.controller.js';
import { requireAuth } from '../middleware/auth.js';

export function createInstallationRouter(): Router {
  const router = Router();

  router.use(requireAuth);
  router.get('/', getInstallation);
  router.put('/', updateInstallation);

  return router;
}
