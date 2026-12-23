import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { closeDb, db } from '../config/db.js';
import { upsertInstallationForUser } from '../repositories/installation.repository.js';
import { bulkInsertConsumptions } from '../repositories/consumption.repository.js';
import {
  createUser,
  findUserByEmail,
} from '../repositories/user.repository.js';
import { upsertWeatherBatch } from '../repositories/weather.repository.js';
import { hashPassword } from '../services/auth.service.js';
import { runForecastForUser } from '../services/forecast.service.js';
import { addDaysIsoDate, getTodayIsoDate } from '../utils/date.js';

export const DEMO_EMAIL = 'demo@solarsmart.local';
export const DEMO_PASSWORD =
  process.env['DEMO_USER_PASSWORD']?.trim() || 'DemoSolar2026!';

export interface SeedDemoSummary {
  userId: number;
  email: string;
  installationId: number;
  weatherDays: number;
  consumptionDays: number;
  forecastTargetDate: string;
  forecastMethod: 'ridge' | 'baseline';
}

export async function seedDemoData(): Promise<SeedDemoSummary> {
  const existing = await findUserByEmail(DEMO_EMAIL);
  if (existing) {
    await db('users').where({ id: existing.id }).delete();
  }

  const passwordHash = await hashPassword(DEMO_PASSWORD);
  const demoUser = await createUser({
    name: 'Demo Rumah Surya',
    email: DEMO_EMAIL,
    passwordHash,
    isDemo: true,
  });

  const { installation } = await upsertInstallationForUser(demoUser.id, {
    name: 'Demo Atap Surya Bandung',
    latitude: -6.9175,
    longitude: 107.6191,
    capacityKwp: 3.2,
    performanceRatio: 0.75,
    emissionFactor: 0.87,
  });

  // Simulasikan keterlambatan data NASA POWER 3 hari dari hari ini
  const weatherEndDate = addDaysIsoDate(getTodayIsoDate(), -3);
  const weatherDaysCount = 365;
  const weatherStartDate = addDaysIsoDate(
    weatherEndDate,
    -(weatherDaysCount - 1),
  );

  const weatherRows: Array<{
    date: string;
    ghi: number;
    tempC: number;
  }> = [];

  for (let i = 0; i < weatherDaysCount; i++) {
    const date = addDaysIsoDate(weatherStartDate, i);
    const seasonal = Math.sin((2 * Math.PI * i) / 365.25);
    const shortWave = Math.cos((2 * Math.PI * i) / 14);
    const baseGhi = 4.65 + 0.75 * seasonal + 0.25 * shortWave;
    const prevGhi = weatherRows[i - 1]?.ghi ?? baseGhi;
    const ghi = Number((0.62 * baseGhi + 0.38 * prevGhi).toFixed(4));
    const tempC = Number((24.8 + 1.4 * seasonal + 0.4 * shortWave).toFixed(2));
    weatherRows.push({ date, ghi, tempC });
  }

  await upsertWeatherBatch(installation.id, weatherRows);

  // Isi 90 hari konsumsi rumah tangga yang beririsan dengan akhir data cuaca
  const consumptionDaysCount = 90;
  const consumptionStartDate = addDaysIsoDate(
    weatherEndDate,
    -(consumptionDaysCount - 1),
  );
  const consumptionRows: Array<{ date: string; kwh: number }> = [];

  for (let i = 0; i < consumptionDaysCount; i++) {
    const date = addDaysIsoDate(consumptionStartDate, i);
    const weekendBoost = i % 7 === 5 || i % 7 === 6 ? 1.8 : 0;
    const wave = 1.1 * Math.sin((2 * Math.PI * i) / 10);
    const kwh = Number((11.4 + weekendBoost + wave).toFixed(3));
    consumptionRows.push({ date, kwh });
  }

  await bulkInsertConsumptions(installation.id, consumptionRows);

  // Latih model Ridge regression nyata dan hitung prediksi awal
  const forecast = await runForecastForUser(demoUser.id);

  return {
    userId: demoUser.id,
    email: DEMO_EMAIL,
    installationId: installation.id,
    weatherDays: weatherRows.length,
    consumptionDays: consumptionRows.length,
    forecastTargetDate: forecast.targetDate,
    forecastMethod: forecast.method,
  };
}

const currentFile = fileURLToPath(import.meta.url);
const isEntrypoint =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(currentFile);

if (isEntrypoint) {
  seedDemoData()
    .then(async (summary) => {
      console.log('Seed Demo SolarSmart berhasil dibuat:');
      console.log(`- Email Demo   : ${summary.email}`);
      console.log(`- Password Demo: ${DEMO_PASSWORD}`);
      console.log(`- Data Cuaca   : ${summary.weatherDays} hari`);
      console.log(`- Data Konsumsi: ${summary.consumptionDays} hari`);
      console.log(
        `- Prediksi     : ${summary.forecastTargetDate} (${summary.forecastMethod})`,
      );
      await closeDb();
    })
    .catch(async (err: unknown) => {
      console.error('Seed demo gagal:', err instanceof Error ? err.message : err);
      await closeDb();
      process.exit(1);
    });
}
