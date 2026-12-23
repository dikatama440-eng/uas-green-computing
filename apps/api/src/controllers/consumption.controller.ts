import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  addConsumptionForUser,
  editConsumptionForUser,
  getConsumptionsForUser,
  importConsumptionsCsvForUser,
  removeConsumptionForUser,
} from '../services/consumption.service.js';
import { AppError, sendOk } from '../utils/response.js';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).default(1),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  month: z
    .string()
    .regex(/^\d{4}-(0[1-9]|1[0-2])$/, 'Format bulan harus YYYY-MM.')
    .optional(),
});

const consumptionBodySchema = z.object({
  date: z.iso.date({ error: 'Format tanggal harus YYYY-MM-DD.' }),
  kwh: z.coerce
    .number({ error: 'Nilai kWh harus berupa angka.' })
    .finite('Nilai kWh tidak valid.')
    .min(0, 'Nilai kWh tidak boleh negatif.')
    .max(10000, 'Nilai kWh maksimal 10.000 per hari.'),
});

const importBodySchema = z.object({
  csv: z.string({ error: 'Isi CSV wajib disertakan.' }),
});

function parseIdParam(rawId: string | string[] | undefined): number {
  const str = Array.isArray(rawId) ? rawId[0] : rawId;
  const num = Number(str);
  if (!Number.isInteger(num) || num <= 0) {
    throw new AppError(400, 'INVALID_ID', 'ID konsumsi tidak valid.');
  }
  return num;
}

export async function listConsumptions(req: Request, res: Response): Promise<void> {
  const query = listQuerySchema.parse(req.query);
  const result = await getConsumptionsForUser(req.authUser!.id, query);
  sendOk(res, result, 200);
}

export async function createConsumptionHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const body = consumptionBodySchema.parse(req.body);
  const item = await addConsumptionForUser(req.authUser!.id, body);
  sendOk(res, { item }, 201);
}

export async function updateConsumptionHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseIdParam(req.params['id']);
  const body = consumptionBodySchema.parse(req.body);
  const item = await editConsumptionForUser(req.authUser!.id, id, body);
  sendOk(res, { item }, 200);
}

export async function deleteConsumptionHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const id = parseIdParam(req.params['id']);
  await removeConsumptionForUser(req.authUser!.id, id);
  sendOk(res, { deleted: true, id }, 200);
}

export async function importConsumptionsHandler(
  req: Request,
  res: Response,
): Promise<void> {
  const csvContent =
    typeof req.body === 'string'
      ? req.body
      : importBodySchema.parse(req.body).csv;

  const result = await importConsumptionsCsvForUser(req.authUser!.id, csvContent);
  sendOk(res, result, 200);
}
