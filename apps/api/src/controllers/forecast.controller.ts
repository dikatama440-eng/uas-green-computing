import type { Request, Response } from 'express';
import {
  getLatestForecastStatusForUser,
  runForecastForUser,
} from '../services/forecast.service.js';
import { sendOk } from '../utils/response.js';

export async function generateForecast(req: Request, res: Response): Promise<void> {
  const forecast = await runForecastForUser(req.authUser!.id);
  sendOk(res, forecast, 200);
}

export async function getLatestForecast(req: Request, res: Response): Promise<void> {
  const status = await getLatestForecastStatusForUser(req.authUser!.id);
  sendOk(res, status, 200);
}
