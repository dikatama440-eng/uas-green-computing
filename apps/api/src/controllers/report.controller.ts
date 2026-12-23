import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  exportMonthlyReportCsvForUser,
  getMonthlyReportForUser,
} from '../services/report.service.js';
import { sendOk } from '../utils/response.js';

const monthQuerySchema = z.object({
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Format parameter month harus YYYY-MM.')
    .optional(),
});

export async function getMonthlyReport(req: Request, res: Response): Promise<void> {
  const { month } = monthQuerySchema.parse(req.query);
  const report = await getMonthlyReportForUser(req.authUser!.id, month);
  sendOk(res, report, 200);
}

export async function exportMonthlyReport(req: Request, res: Response): Promise<void> {
  const { month } = monthQuerySchema.parse(req.query);
  const { filename, csv } = await exportMonthlyReportCsvForUser(
    req.authUser!.id,
    month,
  );

  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.status(200).send(csv);
}
