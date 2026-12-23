import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb, db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  buildSupervisedDataset,
  computeStandardizationStats,
  trainAndEvaluateRidgeModel,
} from '../src/ml/ridgeForecast.js';
import { addDaysIsoDate } from '../src/utils/date.js';

function generateSyntheticWeather(
  startDate: string,
  days: number,
  options: { withScaleShiftInTail?: boolean; pureRandomNoise?: boolean } = {},
) {
  const rows: Array<{ date: string; ghi: number | null; tempC: number | null }> = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysIsoDate(startDate, i);
    if (options.pureRandomNoise) {
      // Sinyal periodik berfrekuensi tinggi/zig-zag kuat di sekitar 5.0
      const ghi = 5.0 + (i % 2 === 0 ? 1.5 : -1.5);
      rows.push({ date, ghi, tempC: 28 });
      continue;
    }

    const baseGhi = 4.6 + 0.9 * Math.sin((2 * Math.PI * i) / 365.25);
    const prev = rows[i - 1]?.ghi ?? baseGhi;
    let ghi = 0.65 * baseGhi + 0.35 * prev;
    let tempC = 28.0 + 1.5 * Math.sin((2 * Math.PI * i) / 365.25);

    if (options.withScaleShiftInTail && i >= Math.floor(days * 0.85)) {
      ghi += 15.0;
      tempC += 20.0;
    }

    rows.push({
      date,
      ghi: Number(ghi.toFixed(4)),
      tempC: Number(tempC.toFixed(2)),
    });
  }
  return rows;
}

describe('Fase 5: Model Prediksi Ridge Regression', () => {
  const app = createApp();

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@test-f5.local').delete();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@test-f5.local').delete();
    await closeDb();
  });

  it('membuang baris dengan data kosong atau tanggal tidak berurutan', () => {
    const rows = generateSyntheticWeather('2026-01-01', 20);
    // Sisipkan data kosong pada hari ke-10 dan celah tanggal
    rows[10] = { date: rows[10]!.date, ghi: null, tempC: 29 };

    const dataset = buildSupervisedDataset(rows);
    // Hari dengan index 10 tidak bisa dipakai sebagai target maupun fitur h-0..h-6 setelahnya
    expect(dataset.some((r) => r.targetDate === rows[10]!.date)).toBe(false);
    expect(dataset.some((r) => r.originDate === rows[10]!.date)).toBe(false);
  });

  it('standarisasi hanya memakai statistik data latih (80% awal) tanpa kebocoran data uji', () => {
    const weather = generateSyntheticWeather('2025-01-01', 240, {
      withScaleShiftInTail: true,
    });
    const dataset = buildSupervisedDataset(weather);
    expect(dataset.length).toBeGreaterThanOrEqual(180);

    const trained = trainAndEvaluateRidgeModel(
      dataset,
      weather[weather.length - 1]!.date,
    );

    const splitIdx = Math.floor(dataset.length * 0.8);
    const expectedTrainStats = computeStandardizationStats(
      dataset.slice(0, splitIdx).map((r) => r.features),
    );
    const fullStats = computeStandardizationStats(dataset.map((r) => r.features));

    // Harus identik dengan statistik data latih, berbeda dari statistik gabungan
    for (let j = 0; j < 5; j++) {
      expect(trained.coefficients.means[j]).toBeCloseTo(
        expectedTrainStats.means[j]!,
        10,
      );
      expect(trained.coefficients.stds[j]).toBeCloseTo(
        expectedTrainStats.stds[j]!,
        10,
      );
    }
    expect(trained.coefficients.means[0]).not.toBeCloseTo(fullStats.means[0]!, 1);
  });

  it('memilih ridge saat MAE model < baseline dan menyimpan koefisien serta melatih ulang hanya jika data baru >= 30 hari', async () => {
    const agent = request.agent(app);
    await agent
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Penguji Prediksi',
        email: 'prediksi@test-f5.local',
        password: 'passwordAman123',
      });

    const instRes = await agent
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Rumah Prediksi',
        latitude: -6.2088,
        longitude: 106.8456,
        capacityKwp: 2.0,
        performanceRatio: 0.75,
      });
    const instId = instRes.body.data.installation.id as number;

    // 1) Kurang dari 180 baris -> harus menolak
    const shortWeather = generateSyntheticWeather('2026-01-01', 100);
    await db('weather_daily').insert(
      shortWeather.map((w) => ({
        installation_id: instId,
        date: w.date,
        ghi: w.ghi,
        temp_c: w.tempC,
      })),
    );

    const failForecast = await agent
      .post('/api/forecast')
      .set('Origin', env.WEB_ORIGIN);
    expect(failForecast.status).toBe(400);
    expect(failForecast.body.error.code).toBe('INSUFFICIENT_WEATHER_DATA');

    // 2) Isi 250 hari berurutan -> cukup untuk melatih
    await db('weather_daily').where({ installation_id: instId }).delete();
    const fullWeather = generateSyntheticWeather('2025-10-01', 250);
    await db('weather_daily').insert(
      fullWeather.map((w) => ({
        installation_id: instId,
        date: w.date,
        ghi: w.ghi,
        temp_c: w.tempC,
      })),
    );

    const firstForecast = await agent
      .post('/api/forecast')
      .set('Origin', env.WEB_ORIGIN);
    expect(firstForecast.status).toBe(200);
    expect(firstForecast.body.data.retrained).toBe(true);
    expect(firstForecast.body.data.method).toBe('ridge');
    expect(firstForecast.body.data.maeModel).toBeLessThan(
      firstForecast.body.data.maeBaseline,
    );
    const expectedTarget1 = addDaysIsoDate(
      fullWeather[fullWeather.length - 1]!.date,
      1,
    );
    expect(firstForecast.body.data.targetDate).toBe(expectedTarget1);
    expect(firstForecast.body.data.kwh).toBeCloseTo(
      2.0 * firstForecast.body.data.ghi * 0.75,
      2,
    );

    // 3) Tambah 5 hari (< 30) -> tidak melatih ulang model
    const extra5 = generateSyntheticWeather(expectedTarget1, 5);
    await db('weather_daily').insert(
      extra5.map((w) => ({
        installation_id: instId,
        date: w.date,
        ghi: w.ghi,
        temp_c: w.tempC,
      })),
    );
    const secondForecast = await agent
      .post('/api/forecast')
      .set('Origin', env.WEB_ORIGIN);
    expect(secondForecast.status).toBe(200);
    expect(secondForecast.body.data.retrained).toBe(false);

    let modelCount = await db('forecast_models')
      .where({ installation_id: instId })
      .count<{ c: string | number }>('id as c')
      .first();
    expect(Number(modelCount?.c)).toBe(1);

    // 4) Tambah 30 hari berikutnya (total +35 >= 30) -> melatih ulang model
    const after5 = addDaysIsoDate(extra5[extra5.length - 1]!.date, 1);
    const extra30 = generateSyntheticWeather(after5, 30);
    await db('weather_daily').insert(
      extra30.map((w) => ({
        installation_id: instId,
        date: w.date,
        ghi: w.ghi,
        temp_c: w.tempC,
      })),
    );
    const thirdForecast = await agent
      .post('/api/forecast')
      .set('Origin', env.WEB_ORIGIN);
    expect(thirdForecast.status).toBe(200);
    expect(thirdForecast.body.data.retrained).toBe(true);

    modelCount = await db('forecast_models')
      .where({ installation_id: instId })
      .count<{ c: string | number }>('id as c')
      .first();
    expect(Number(modelCount?.c)).toBe(2);

    // 5) GET /api/forecast/latest mengembalikan hasil terbaru
    const latestRes = await agent.get('/api/forecast/latest');
    expect(latestRes.status).toBe(200);
    expect(latestRes.body.data.forecast.targetDate).toBe(
      thirdForecast.body.data.targetDate,
    );
  });

  it('memakai baseline jika MAE model tidak lebih kecil dari MAE baseline', () => {
    const constantRows = Array.from({ length: 220 }, (_, i) => ({
      date: addDaysIsoDate('2025-01-01', i),
      ghi: 5.0,
      tempC: 29.0,
    }));
    const dataset = buildSupervisedDataset(constantRows);
    const trained = trainAndEvaluateRidgeModel(
      dataset,
      constantRows[constantRows.length - 1]!.date,
    );

    expect(trained.maeModel).toBeGreaterThanOrEqual(trained.maeBaseline);
    expect(trained.method).toBe('baseline');
  });
});
