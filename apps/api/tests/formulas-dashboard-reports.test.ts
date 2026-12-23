import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb, db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { sanitizeCsvCell } from '../src/utils/csv.js';
import {
  aggregateEnergyMetrics,
  calculateAvoidedEmissionKg,
  calculateCoveragePercent,
  calculateProductionKwh,
  calculateSelfConsumedKwh,
} from '../src/utils/solarFormulas.js';

describe('Fase 4: Rumus Energi, Dashboard, dan Laporan', () => {
  const app = createApp();

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@test-f4.local').delete();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@test-f4.local').delete();
    await closeDb();
  });

  it('menghitung rumus solar dengan tepat: 2 kWp x 4,5 x 0,75 = 6,75 kWh', () => {
    const prod = calculateProductionKwh(2, 4.5, 0.75);
    expect(prod).toBeCloseTo(6.75, 6);

    expect(calculateSelfConsumedKwh(6.75, 10)).toBeCloseTo(6.75, 6);
    expect(calculateSelfConsumedKwh(6.75, 4.2)).toBeCloseTo(4.2, 6);
    expect(calculateCoveragePercent(6.75, 10)).toBeCloseTo(67.5, 6);
    expect(calculateAvoidedEmissionKg(6.75, 0.87)).toBeCloseTo(5.8725, 6);
  });

  it('mencegah pembagian dengan nol ketika konsumsi 0 dan hanya menghitung hari dengan cuaca DAN konsumsi', () => {
    expect(calculateCoveragePercent(5, 0)).toBe(0);

    const aggZero = aggregateEnergyMetrics(
      [
        { date: '2026-12-01', ghi: 4.5, consumptionKwh: 0 },
        { date: '2026-12-02', ghi: 5.0, consumptionKwh: null }, // tidak punya konsumsi
        { date: '2026-12-03', ghi: null, consumptionKwh: 8.0 }, // tidak punya GHI
      ],
      { capacityKwp: 2, performanceRatio: 0.75, emissionFactor: 0.87 },
    );

    expect(aggZero.matchedDays).toBe(1);
    expect(aggZero.totalProductionKwh).toBe(6.75);
    expect(aggZero.totalConsumptionKwh).toBe(0);
    expect(aggZero.totalSelfConsumedKwh).toBe(0);
    expect(aggZero.coveragePercent).toBe(0);
    expect(aggZero.avoidedEmissionKg).toBe(0);
  });

  it('mencegah CSV injection pada cell ekspor laporan', () => {
    expect(sanitizeCsvCell('=CMD|"/C calc"!A0')).toBe('"\'=CMD|""/C calc""!A0"');
    expect(sanitizeCsvCell('=1+1')).toBe("'=1+1");
    expect(sanitizeCsvCell('+1+1')).toBe("'+1+1");
    expect(sanitizeCsvCell('-2+3')).toBe("'-2+3");
    expect(sanitizeCsvCell('@SUM(A1:A2)')).toBe("'@SUM(A1:A2)");
    expect(sanitizeCsvCell('\t=1+1')).toBe('"\'\t=1+1"');
    expect(sanitizeCsvCell('Rumah Jakarta')).toBe('Rumah Jakarta');
  });

  it('menghitung dashboard 7/30/90 hari dari tanggal cuaca terakhir serta laporan bulanan & ekspor CSV aman', async () => {
    const agent = request.agent(app);
    await agent
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Pengguna Laporan',
        email: 'laporan@test-f4.local',
        password: 'passwordAman123',
      });

    // Pakai nama yang berpotensi CSV injection untuk memverifikasi sanitasi saat ekspor
    const instRes = await agent
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: '=Rumah Surya Utama',
        latitude: -6.2088,
        longitude: 106.8456,
        capacityKwp: 2.0,
        performanceRatio: 0.75,
        emissionFactor: 0.87,
      });
    const instId = instRes.body.data.installation.id as number;

    // Masukkan data cuaca hingga 2026-12-20 dan konsumsi pada sebagian hari
    await db('weather_daily').insert([
      { installation_id: instId, date: '2026-11-15', ghi: 5.0, temp_c: 29.0 },
      { installation_id: instId, date: '2026-12-10', ghi: 4.0, temp_c: 28.0 },
      { installation_id: instId, date: '2026-12-18', ghi: 4.5, temp_c: 29.5 },
      { installation_id: instId, date: '2026-12-19', ghi: 4.5, temp_c: 29.2 },
      { installation_id: instId, date: '2026-12-20', ghi: 4.0, temp_c: 28.8 },
    ]);

    await db('consumptions').insert([
      { installation_id: instId, date: '2026-11-15', kwh: 10.0 },
      { installation_id: instId, date: '2026-12-10', kwh: 8.0 },
      { installation_id: instId, date: '2026-12-18', kwh: 10.0 }, // prod = 6.75, terpakai = 6.75
      { installation_id: instId, date: '2026-12-19', kwh: 5.0 },  // prod = 6.75, terpakai = 5.0
      { installation_id: instId, date: '2026-12-21', kwh: 9.0 },  // tidak punya cuaca -> tidak dihitung
    ]);

    // Filter 7 hari dari 2026-12-20 -> rentang 2026-12-14 s.d. 2026-12-20
    const dash7 = await agent.get('/api/dashboard?days=7');
    expect(dash7.status).toBe(200);
    expect(dash7.body.data.window).toEqual({
      startDate: '2026-12-14',
      endDate: '2026-12-20',
    });
    expect(dash7.body.data.summary.matchedDays).toBe(2);
    expect(dash7.body.data.summary.totalProductionKwh).toBeCloseTo(13.5, 3);
    expect(dash7.body.data.summary.totalConsumptionKwh).toBeCloseTo(15.0, 3);
    expect(dash7.body.data.summary.totalSelfConsumedKwh).toBeCloseTo(11.75, 3);
    expect(dash7.body.data.summary.coveragePercent).toBeCloseTo(78.33, 2);
    expect(dash7.body.data.summary.avoidedEmissionKg).toBeCloseTo(10.223, 3);

    // Filter 30 hari dari 2026-12-20 -> ikut menyertakan 2026-12-10
    const dash30 = await agent.get('/api/dashboard?days=30');
    expect(dash30.status).toBe(200);
    expect(dash30.body.data.summary.matchedDays).toBe(3);

    // Filter 90 hari -> ikut menyertakan 2026-11-15
    const dash90 = await agent.get('/api/dashboard?days=90');
    expect(dash90.status).toBe(200);
    expect(dash90.body.data.summary.matchedDays).toBe(4);

    // Laporan bulanan 2026-12
    const rep = await agent.get('/api/reports/monthly?month=2026-12');
    expect(rep.status).toBe(200);
    expect(rep.body.data.summary.matchedDays).toBe(3);
    expect(rep.body.data.availableMonths).toContain('2026-12');
    expect(rep.body.data.availableMonths).toContain('2026-11');

    // Ekspor CSV bulanan mencegah CSV injection
    const csvRes = await agent.get('/api/reports/export?month=2026-12');
    expect(csvRes.status).toBe(200);
    expect(csvRes.headers['content-type']).toContain('text/csv');
    expect(csvRes.text).toContain("'=Rumah Surya Utama");
    expect(csvRes.text).toContain('TOTAL');
  });
});
