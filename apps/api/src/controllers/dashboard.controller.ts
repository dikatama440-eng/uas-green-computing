import type { Request, Response } from 'express';
import { z } from 'zod';
import { getDashboardForUser, type DashboardDays } from '../services/dashboard.service.js';
import { sendOk } from '../utils/response.js';

const dashboardQuerySchema = z.object({
  days: z
    .enum(['7', '30', '90'], {
      error: 'Parameter days harus bernilai 7, 30, atau 90.',
    })
    .default('30')
    .transform((v) => Number(v) as DashboardDays),
});

export async function getDashboard(req: Request, res: Response): Promise<void> {
  const { days } = dashboardQuerySchema.parse(req.query);
  const data = await getDashboardForUser(req.authUser!.id, days);
  sendOk(res, data, 200);
}
