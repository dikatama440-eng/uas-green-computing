import { Router } from 'express';
import {
  createConsumptionHandler,
  deleteConsumptionHandler,
  importConsumptionsHandler,
  listConsumptions,
  updateConsumptionHandler,
} from '../controllers/consumption.controller.js';
import { requireAuth } from '../middleware/auth.js';

export function createConsumptionRouter(): Router {
  const router = Router();

  router.use(requireAuth);
  router.get('/', listConsumptions);
  router.post('/', createConsumptionHandler);
  router.post('/import', importConsumptionsHandler);
  router.put('/:id', updateConsumptionHandler);
  router.delete('/:id', deleteConsumptionHandler);

  return router;
}
