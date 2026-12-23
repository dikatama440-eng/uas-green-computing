import type { Request, Response } from 'express';
import { getGreenMetricsForUser } from '../services/green.service.js';
import { sendOk } from '../utils/response.js';

export async function getGreenMetrics(req: Request, res: Response): Promise<void> {
  const metrics = await getGreenMetricsForUser(req.authUser!.id);
  sendOk(res, metrics, 200);
}
