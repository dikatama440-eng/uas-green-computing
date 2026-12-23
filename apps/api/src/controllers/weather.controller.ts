import type { Request, Response } from 'express';
import {
  getWeatherOverviewForUser,
  syncWeatherForUser,
} from '../services/weather.service.js';
import { sendOk } from '../utils/response.js';

export async function getWeatherStatus(req: Request, res: Response): Promise<void> {
  const overview = await getWeatherOverviewForUser(req.authUser!.id);
  sendOk(res, overview, 200);
}

export async function syncWeather(req: Request, res: Response): Promise<void> {
  const result = await syncWeatherForUser(req.authUser!.id);
  sendOk(res, result, 200);
}
