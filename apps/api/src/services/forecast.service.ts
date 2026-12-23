import { db } from '../config/db.js';
import {
  buildSupervisedDataset,
  extractNextDayFeatures,
  MIN_VALID_FORECAST_ROWS,
  predictFromStoredModel,
  trainAndEvaluateRidgeModel,
} from '../ml/ridgeForecast.js';
import {
  findLatestForecast,
  findLatestForecastModel,
  insertForecastModel,
  upsertForecast,
  type ForecastModelRecord,
  type ForecastRecord,
} from '../repositories/forecast.repository.js';
import { listAllValidWeatherAsc } from '../repositories/weather.repository.js';
import { diffDaysIsoDate } from '../utils/date.js';
import { AppError } from '../utils/response.js';
import { calculateProductionKwh, roundTo } from '../utils/solarFormulas.js';
import { requireInstallationForUser } from './installation.service.js';

const RETRAIN_INTERVAL_DAYS = 30;

export interface ForecastViewModel {
  targetDate: string;
  ghi: number;
  kwh: number;
  method: 'ridge' | 'baseline';
  maeModel: number;
  maeBaseline: number;
  trainRows: number;
  trainMs: number;
  trainedUntil: string;
  latencyMs: number;
  modelBytes: number;
  retrained: boolean;
  reasonNote: string;
}

function buildForecastReasonNote(method: 'ridge' | 'baseline'): string {
  return method === 'ridge'
    ? 'Model Ridge regression memiliki MAE lebih kecil dari baseline rata-rata 7 hari terakhir pada uji kronologis 20%.'
    : 'MAE model Ridge regression tidak lebih kecil dari MAE baseline, sehingga sistem menggunakan metode baseline rata-rata GHI 7 hari terakhir.';
}

function mapToView(
  forecast: ForecastRecord,
  model: ForecastModelRecord,
  retrained: boolean,
): ForecastViewModel {
  return {
    targetDate: forecast.targetDate,
    ghi: forecast.ghi,
    kwh: forecast.kwh,
    method: forecast.method,
    maeModel: model.maeModel,
    maeBaseline: model.maeBaseline,
    trainRows: model.trainRows,
    trainMs: model.trainMs,
    trainedUntil: model.trainedUntil,
    latencyMs: forecast.latencyMs,
    modelBytes: model.modelBytes,
    retrained,
    reasonNote: buildForecastReasonNote(forecast.method),
  };
}

export async function runForecastForUser(userId: number): Promise<ForecastViewModel> {
  const installation = await requireInstallationForUser(userId);
  const weatherAsc = await listAllValidWeatherAsc(installation.id);

  if (weatherAsc.length === 0) {
    throw new AppError(
      400,
      'INSUFFICIENT_WEATHER_DATA',
      'Belum ada data cuaca tersimpan. Silakan sinkronkan data cuaca NASA POWER terlebih dahulu.',
    );
  }

  const dataset = buildSupervisedDataset(
    weatherAsc.map((w) => ({
      date: w.date,
      ghi: w.ghi,
      tempC: w.tempC,
    })),
  );

  if (dataset.length < MIN_VALID_FORECAST_ROWS) {
    throw new AppError(
      400,
      'INSUFFICIENT_WEATHER_DATA',
      `Data cuaca valid belum cukup untuk melatih model prediksi (tersedia ${dataset.length} baris berurutan, minimal ${MIN_VALID_FORECAST_ROWS} baris).`,
    );
  }

  const nextInput = extractNextDayFeatures(
    weatherAsc.map((w) => ({
      date: w.date,
      ghi: w.ghi,
      tempC: w.tempC,
    })),
  );

  if (!nextInput) {
    throw new AppError(
      400,
      'INSUFFICIENT_WEATHER_DATA',
      'Data cuaca pada 7 hari berurutan terakhir tidak lengkap untuk membentuk fitur prediksi.',
    );
  }

  let model = await findLatestForecastModel(installation.id);
  let retrained = false;

  const daysSinceLastTrain = model
    ? diffDaysIsoDate(model.trainedUntil, nextInput.latestWeatherDate)
    : Number.POSITIVE_INFINITY;

  if (!model || daysSinceLastTrain >= RETRAIN_INTERVAL_DAYS) {
    const trained = trainAndEvaluateRidgeModel(
      dataset,
      nextInput.latestWeatherDate,
    );
    model = await insertForecastModel({
      installationId: installation.id,
      coefficients: trained.coefficients,
      maeModel: trained.maeModel,
      maeBaseline: trained.maeBaseline,
      method: trained.method,
      trainRows: trained.trainRows,
      trainMs: trained.trainMs,
      trainedUntil: trained.trainedUntil,
    });
    retrained = true;
  }

  const predStart = performance.now();
  const rawPredictedGhi =
    model.method === 'ridge'
      ? predictFromStoredModel(model.coefficients, nextInput.features)
      : Math.max(0, nextInput.baselineGhi);

  const predictedGhi = roundTo(rawPredictedGhi, 4);
  const predictedKwh = roundTo(
    calculateProductionKwh(
      installation.capacityKwp,
      predictedGhi,
      installation.performanceRatio,
    ),
    3,
  );
  const latencyMs = Math.max(1, Math.round(performance.now() - predStart));

  const savedForecast = await upsertForecast({
    installationId: installation.id,
    targetDate: nextInput.targetDate,
    ghi: predictedGhi,
    kwh: predictedKwh,
    method: model.method,
    latencyMs,
  });

  await db('ai_cache').where({ user_id: userId }).delete();

  return mapToView(savedForecast, model, retrained);
}

export async function getLatestForecastStatusForUser(userId: number): Promise<{
  forecast: ForecastViewModel | null;
  validRowCount: number;
  minRequiredRows: number;
  weatherLatestDate: string | null;
}> {
  const installation = await requireInstallationForUser(userId);
  const [weatherAsc, latestModel, latestForecast] = await Promise.all([
    listAllValidWeatherAsc(installation.id),
    findLatestForecastModel(installation.id),
    findLatestForecast(installation.id),
  ]);

  const dataset = buildSupervisedDataset(
    weatherAsc.map((w) => ({
      date: w.date,
      ghi: w.ghi,
      tempC: w.tempC,
    })),
  );

  const validGhiDates = weatherAsc
    .filter((w) => w.ghi !== null)
    .map((w) => w.date);
  const weatherLatestDate = validGhiDates[validGhiDates.length - 1] ?? null;

  return {
    forecast:
      latestForecast && latestModel
        ? mapToView(latestForecast, latestModel, false)
        : null,
    validRowCount: dataset.length,
    minRequiredRows: MIN_VALID_FORECAST_ROWS,
    weatherLatestDate,
  };
}
