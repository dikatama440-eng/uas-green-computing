import type { Request, Response } from 'express';
import { z } from 'zod';
import {
  getInstallationForUser,
  saveInstallationForUser,
} from '../services/installation.service.js';
import { sendOk } from '../utils/response.js';

const installationSchema = z.object({
  name: z
    .string({ error: 'Nama instalasi wajib diisi.' })
    .trim()
    .min(2, 'Nama instalasi minimal 2 karakter.')
    .max(120, 'Nama instalasi maksimal 120 karakter.'),
  latitude: z.coerce
    .number({ error: 'Latitude harus berupa angka.' })
    .finite('Latitude tidak valid.')
    .min(-90, 'Latitude minimal -90.')
    .max(90, 'Latitude maksimal 90.'),
  longitude: z.coerce
    .number({ error: 'Longitude harus berupa angka.' })
    .finite('Longitude tidak valid.')
    .min(-180, 'Longitude minimal -180.')
    .max(180, 'Longitude maksimal 180.'),
  capacityKwp: z.coerce
    .number({ error: 'Kapasitas kWp harus berupa angka.' })
    .finite('Kapasitas kWp tidak valid.')
    .min(0.1, 'Kapasitas kWp minimal 0,1 kWp.')
    .max(100, 'Kapasitas kWp maksimal 100 kWp.'),
  performanceRatio: z.coerce
    .number({ error: 'Performance ratio harus berupa angka.' })
    .finite('Performance ratio tidak valid.')
    .min(0.1, 'Performance ratio minimal 0,1.')
    .max(1, 'Performance ratio maksimal 1,0.')
    .default(0.75),
  emissionFactor: z.coerce
    .number({ error: 'Faktor emisi harus berupa angka.' })
    .finite('Faktor emisi tidak valid.')
    .min(0.01, 'Faktor emisi minimal 0,01 kgCO2/kWh.')
    .max(5, 'Faktor emisi maksimal 5,0 kgCO2/kWh.')
    .default(0.87),
});

export async function getInstallation(req: Request, res: Response): Promise<void> {
  const installation = await getInstallationForUser(req.authUser!.id);
  sendOk(res, { installation }, 200);
}

export async function updateInstallation(req: Request, res: Response): Promise<void> {
  const input = installationSchema.parse(req.body);
  const result = await saveInstallationForUser(req.authUser!.id, input);
  sendOk(res, result, 200);
}
