import { Router } from 'express';
import {
  exportMonthlyReport,
  getMonthlyReport,
} from '../controllers/report.controller.js';
import { requireAuth } from '../middleware/auth.js';

export function createReportRouter(): Router {
  const router = Router();

  router.use(requireAuth);
  router.get('/monthly', getMonthlyReport);
  router.get('/export', exportMonthlyReport);

  return router;
}
