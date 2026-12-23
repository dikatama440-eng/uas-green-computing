import { db } from '../config/db.js';
import type { StoredRidgeCoefficients } from '../ml/ridgeForecast.js';

interface ForecastModelRow {
  id: number;
  installation_id: number;
  coefficients: string | StoredRidgeCoefficients;
  mae_model: string | number;
  mae_baseline: string | number;
  method: string;
  train_rows: number;
  train_ms: number;
  trained_until: string;
  created_at: string;
}

interface ForecastRow {
  id: number;
  installation_id: number;
  target_date: string;
  ghi: string | number;
  kwh: string | number;
  method: string;
  latency_ms: number;
  created_at: string;
}

export interface ForecastModelRecord {
  id: number;
  installationId: number;
  coefficients: StoredRidgeCoefficients;
  modelBytes: number;
  maeModel: number;
  maeBaseline: number;
  method: 'ridge' | 'baseline';
  trainRows: number;
  trainMs: number;
  trainedUntil: string;
  createdAt: string;
}

export interface ForecastRecord {
  id: number;
  installationId: number;
  targetDate: string;
  ghi: number;
  kwh: number;
  method: 'ridge' | 'baseline';
  latencyMs: number;
  createdAt: string;
}

function parseCoefficients(
  raw: string | StoredRidgeCoefficients,
): { parsed: StoredRidgeCoefficients; modelBytes: number } {
  if (typeof raw === 'string') {
    return {
      parsed: JSON.parse(raw) as StoredRidgeCoefficients,
      modelBytes: Buffer.byteLength(raw, 'utf8'),
    };
  }
  const serialized = JSON.stringify(raw);
  return {
    parsed: raw,
    modelBytes: Buffer.byteLength(serialized, 'utf8'),
  };
}

function mapModel(row: ForecastModelRow): ForecastModelRecord {
  const { parsed, modelBytes } = parseCoefficients(row.coefficients);
  return {
    id: Number(row.id),
    installationId: Number(row.installation_id),
    coefficients: parsed,
    modelBytes,
    maeModel: Number(row.mae_model),
    maeBaseline: Number(row.mae_baseline),
    method: row.method === 'baseline' ? 'baseline' : 'ridge',
    trainRows: Number(row.train_rows),
    trainMs: Number(row.train_ms),
    trainedUntil: String(row.trained_until).slice(0, 10),
    createdAt: String(row.created_at),
  };
}

function mapForecast(row: ForecastRow): ForecastRecord {
  return {
    id: Number(row.id),
    installationId: Number(row.installation_id),
    targetDate: String(row.target_date).slice(0, 10),
    ghi: Number(row.ghi),
    kwh: Number(row.kwh),
    method: row.method === 'baseline' ? 'baseline' : 'ridge',
    latencyMs: Number(row.latency_ms),
    createdAt: String(row.created_at),
  };
}

export async function findLatestForecastModel(
  installationId: number,
): Promise<ForecastModelRecord | null> {
  const row = await db<ForecastModelRow>('forecast_models')
    .where({ installation_id: installationId })
    .orderBy('id', 'desc')
    .first();

  return row ? mapModel(row) : null;
}

export async function insertForecastModel(input: {
  installationId: number;
  coefficients: StoredRidgeCoefficients;
  maeModel: number;
  maeBaseline: number;
  method: 'ridge' | 'baseline';
  trainRows: number;
  trainMs: number;
  trainedUntil: string;
}): Promise<ForecastModelRecord> {
  const [insertedId] = await db('forecast_models').insert({
    installation_id: input.installationId,
    coefficients: JSON.stringify(input.coefficients),
    mae_model: input.maeModel,
    mae_baseline: input.maeBaseline,
    method: input.method,
    train_rows: input.trainRows,
    train_ms: input.trainMs,
    trained_until: input.trainedUntil,
  });

  const row = await db<ForecastModelRow>('forecast_models')
    .where({ id: Number(insertedId) })
    .first();

  if (!row) {
    throw new Error('Gagal membaca model prediksi setelah disimpan.');
  }
  return mapModel(row);
}

export async function findLatestForecast(
  installationId: number,
): Promise<ForecastRecord | null> {
  const row = await db<ForecastRow>('forecasts')
    .where({ installation_id: installationId })
    .orderBy('target_date', 'desc')
    .orderBy('id', 'desc')
    .first();

  return row ? mapForecast(row) : null;
}

export async function upsertForecast(input: {
  installationId: number;
  targetDate: string;
  ghi: number;
  kwh: number;
  method: 'ridge' | 'baseline';
  latencyMs: number;
}): Promise<ForecastRecord> {
  await db('forecasts')
    .insert({
      installation_id: input.installationId,
      target_date: input.targetDate,
      ghi: input.ghi,
      kwh: input.kwh,
      method: input.method,
      latency_ms: input.latencyMs,
    })
    .onConflict(['installation_id', 'target_date'])
    .merge(['ghi', 'kwh', 'method', 'latency_ms']);

  const row = await db<ForecastRow>('forecasts')
    .where({
      installation_id: input.installationId,
      target_date: input.targetDate,
    })
    .first();

  if (!row) {
    throw new Error('Gagal membaca hasil prediksi setelah disimpan.');
  }
  return mapForecast(row);
}
