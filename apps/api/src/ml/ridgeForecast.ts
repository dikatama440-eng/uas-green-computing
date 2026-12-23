import { addDaysIsoDate } from '../utils/date.js';

export interface WeatherInputPoint {
  date: string;
  ghi: number | null;
  tempC: number | null;
}

export interface SupervisedForecastRow {
  originDate: string;
  targetDate: string;
  features: number[]; // [ghi_h0, ghi_h1, ghi_h2, ghi_mean7, temp_h0, sin_doy, cos_doy]
  baselineGhi: number; // ghi_mean7
  targetGhi: number; // ghi at targetDate
}

export interface StoredRidgeCoefficients {
  featureNames: string[];
  means: number[];
  stds: number[];
  weights: number[];
  intercept: number;
  lambda: number;
  totalValidRows: number;
  testRows: number;
}

export interface TrainedForecastModelResult {
  coefficients: StoredRidgeCoefficients;
  maeModel: number;
  maeBaseline: number;
  method: 'ridge' | 'baseline';
  trainRows: number;
  trainMs: number;
  trainedUntil: string;
  modelBytes: number;
}

export const MIN_VALID_FORECAST_ROWS = 180;
export const FEATURE_NAMES = [
  'ghi_h0',
  'ghi_h1',
  'ghi_h2',
  'ghi_mean7',
  'temp_h0',
  'sin_doy',
  'cos_doy',
];

function getDayOfYear(isoDate: string): number {
  const [yStr, mStr, dStr] = isoDate.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const current = Date.UTC(year, month - 1, day);
  const startOfYear = Date.UTC(year, 0, 0);
  return Math.round((current - startOfYear) / 86_400_000);
}

function buildFeatureVectorAtOrigin(
  byDate: Map<string, { ghi: number | null; tempC: number | null }>,
  originDate: string,
  targetDate: string,
): { features: number[]; baselineGhi: number } | null {
  const h0 = byDate.get(originDate);
  const h1 = byDate.get(addDaysIsoDate(originDate, -1));
  const h2 = byDate.get(addDaysIsoDate(originDate, -2));

  if (
    !h0 ||
    h0.ghi === null ||
    h0.tempC === null ||
    !h1 ||
    h1.ghi === null ||
    !h2 ||
    h2.ghi === null
  ) {
    return null;
  }

  let sum7 = 0;
  for (let offset = 0; offset < 7; offset++) {
    const dayPoint = byDate.get(addDaysIsoDate(originDate, -offset));
    if (!dayPoint || dayPoint.ghi === null || !Number.isFinite(dayPoint.ghi)) {
      return null;
    }
    sum7 += dayPoint.ghi;
  }
  const mean7 = sum7 / 7;

  const doy = getDayOfYear(targetDate);
  const angle = (2 * Math.PI * doy) / 365.25;
  const sinDoy = Math.sin(angle);
  const cosDoy = Math.cos(angle);

  return {
    features: [
      h0.ghi,
      h1.ghi,
      h2.ghi,
      mean7,
      h0.tempC,
      sinDoy,
      cosDoy,
    ],
    baselineGhi: mean7,
  };
}

/**
 * Membangun dataset supervised kronologis tanpa kebocoran data.
 * Baris dengan data kosong atau tanggal tidak berurutan dibuang.
 */
export function buildSupervisedDataset(
  weatherAsc: WeatherInputPoint[],
): SupervisedForecastRow[] {
  const byDate = new Map<string, { ghi: number | null; tempC: number | null }>();
  for (const item of weatherAsc) {
    byDate.set(item.date, { ghi: item.ghi, tempC: item.tempC });
  }

  const dates = [...byDate.keys()].sort();
  const rows: SupervisedForecastRow[] = [];

  for (const originDate of dates) {
    const targetDate = addDaysIsoDate(originDate, 1);
    const targetPoint = byDate.get(targetDate);
    if (!targetPoint || targetPoint.ghi === null || !Number.isFinite(targetPoint.ghi)) {
      continue;
    }

    const built = buildFeatureVectorAtOrigin(byDate, originDate, targetDate);
    if (!built) {
      continue;
    }

    rows.push({
      originDate,
      targetDate,
      features: built.features,
      baselineGhi: built.baselineGhi,
      targetGhi: targetPoint.ghi,
    });
  }

  return rows;
}

export function extractNextDayFeatures(weatherAsc: WeatherInputPoint[]): {
  latestWeatherDate: string;
  targetDate: string;
  features: number[];
  baselineGhi: number;
} | null {
  const validGhiDates = weatherAsc
    .filter((w) => w.ghi !== null && Number.isFinite(w.ghi))
    .map((w) => w.date)
    .sort();

  const latestWeatherDate = validGhiDates[validGhiDates.length - 1];
  if (!latestWeatherDate) {
    return null;
  }

  const byDate = new Map<string, { ghi: number | null; tempC: number | null }>();
  for (const item of weatherAsc) {
    byDate.set(item.date, { ghi: item.ghi, tempC: item.tempC });
  }

  const targetDate = addDaysIsoDate(latestWeatherDate, 1);
  const built = buildFeatureVectorAtOrigin(byDate, latestWeatherDate, targetDate);
  if (!built) {
    return null;
  }

  return {
    latestWeatherDate,
    targetDate,
    features: built.features,
    baselineGhi: built.baselineGhi,
  };
}

export function computeStandardizationStats(matrix: number[][]): {
  means: number[];
  stds: number[];
} {
  const numRows = matrix.length;
  const numCols = matrix[0]?.length ?? 0;
  const means = new Array<number>(numCols).fill(0);
  const stds = new Array<number>(numCols).fill(1);

  if (numRows === 0 || numCols === 0) {
    return { means, stds };
  }

  for (const row of matrix) {
    for (let j = 0; j < numCols; j++) {
      means[j] = (means[j] ?? 0) + (row[j] ?? 0);
    }
  }
  for (let j = 0; j < numCols; j++) {
    means[j] = (means[j] ?? 0) / numRows;
  }

  const variances = new Array<number>(numCols).fill(0);
  for (const row of matrix) {
    for (let j = 0; j < numCols; j++) {
      const diff = (row[j] ?? 0) - (means[j] ?? 0);
      variances[j] = (variances[j] ?? 0) + diff * diff;
    }
  }
  for (let j = 0; j < numCols; j++) {
    const std = Math.sqrt((variances[j] ?? 0) / numRows);
    stds[j] = std > 1e-9 ? std : 1;
  }

  return { means, stds };
}

export function standardizeRow(
  row: number[],
  means: number[],
  stds: number[],
): number[] {
  return row.map((val, j) => (val - (means[j] ?? 0)) / (stds[j] ?? 1));
}

function solveLinearSystem(A: number[][], b: number[]): number[] {
  const n = b.length;
  const aug = A.map((row, i) => [...row, b[i] ?? 0]);

  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    let maxAbs = Math.abs(aug[col]?.[col] ?? 0);
    for (let r = col + 1; r < n; r++) {
      const candidate = Math.abs(aug[r]?.[col] ?? 0);
      if (candidate > maxAbs) {
        maxAbs = candidate;
        pivotRow = r;
      }
    }

    if (maxAbs < 1e-12) {
      throw new Error('Matriks normal equation singular saat melatih Ridge regression.');
    }

    if (pivotRow !== col) {
      const temp = aug[col]!;
      aug[col] = aug[pivotRow]!;
      aug[pivotRow] = temp;
    }

    const pivotVal = aug[col]![col]!;
    for (let j = col; j <= n; j++) {
      aug[col]![j] = aug[col]![j]! / pivotVal;
    }

    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = aug[r]![col]!;
      if (factor === 0) continue;
      for (let j = col; j <= n; j++) {
        aug[r]![j] = aug[r]![j]! - factor * aug[col]![j]!;
      }
    }
  }

  return aug.map((row) => row[n] ?? 0);
}

/**
 * Menyelesaikan Ridge Regression (normal equation) untuk matriks fitur terstandarisasi X
 * dengan kolom bias tidak dikenai penalti regularisasi.
 */
export function fitRidgeNormalEquation(
  standardizedX: number[][],
  y: number[],
  lambda = 1.0,
): { intercept: number; weights: number[] } {
  const numRows = standardizedX.length;
  const numFeatures = standardizedX[0]?.length ?? 0;
  const dim = numFeatures + 1; // indeks 0 adalah intercept

  const xtx = Array.from({ length: dim }, () => new Array<number>(dim).fill(0));
  const xty = new Array<number>(dim).fill(0);

  for (let i = 0; i < numRows; i++) {
    const row = [1, ...(standardizedX[i] ?? [])];
    const yi = y[i] ?? 0;

    for (let r = 0; r < dim; r++) {
      const xr = row[r] ?? 0;
      xty[r] = (xty[r] ?? 0) + xr * yi;
      for (let c = r; c < dim; c++) {
        xtx[r]![c] = xtx[r]![c]! + xr * (row[c] ?? 0);
      }
    }
  }

  for (let r = 0; r < dim; r++) {
    for (let c = 0; c < r; c++) {
      xtx[r]![c] = xtx[c]![r]!;
    }
    if (r > 0) {
      xtx[r]![r] = xtx[r]![r]! + lambda;
    }
  }

  const beta = solveLinearSystem(xtx, xty);
  return {
    intercept: beta[0] ?? 0,
    weights: beta.slice(1),
  };
}

export function predictFromStoredModel(
  coefficients: StoredRidgeCoefficients,
  rawFeatures: number[],
): number {
  const stdRow = standardizeRow(
    rawFeatures,
    coefficients.means,
    coefficients.stds,
  );
  let pred = coefficients.intercept;
  for (let j = 0; j < coefficients.weights.length; j++) {
    pred += (coefficients.weights[j] ?? 0) * (stdRow[j] ?? 0);
  }
  return Math.max(0, pred);
}

export function trainAndEvaluateRidgeModel(
  dataset: SupervisedForecastRow[],
  trainedUntil: string,
  lambda = 1.0,
): TrainedForecastModelResult {
  if (dataset.length < MIN_VALID_FORECAST_ROWS) {
    throw new Error(
      `Data valid tidak mencukupi (${dataset.length} baris, minimal ${MIN_VALID_FORECAST_ROWS}).`,
    );
  }

  const startMs = performance.now();

  // Split kronologis 80/20 tanpa shuffle
  const splitIdx = Math.floor(dataset.length * 0.8);
  const trainSet = dataset.slice(0, splitIdx);
  const testSet = dataset.slice(splitIdx);

  const trainRawX = trainSet.map((r) => r.features);
  const trainY = trainSet.map((r) => r.targetGhi);

  // Standarisasi HANYA memakai statistik data latih
  const { means, stds } = computeStandardizationStats(trainRawX);
  const trainStdX = trainRawX.map((row) => standardizeRow(row, means, stds));

  const { intercept, weights } = fitRidgeNormalEquation(trainStdX, trainY, lambda);

  const coefficients: StoredRidgeCoefficients = {
    featureNames: FEATURE_NAMES,
    means,
    stds,
    weights,
    intercept,
    lambda,
    totalValidRows: dataset.length,
    testRows: testSet.length,
  };

  let sumModelAbsErr = 0;
  let sumBaselineAbsErr = 0;

  for (const row of testSet) {
    const modelPred = predictFromStoredModel(coefficients, row.features);
    const baselinePred = Math.max(0, row.baselineGhi);
    sumModelAbsErr += Math.abs(row.targetGhi - modelPred);
    sumBaselineAbsErr += Math.abs(row.targetGhi - baselinePred);
  }

  const maeModel = Number((sumModelAbsErr / testSet.length).toFixed(6));
  const maeBaseline = Number((sumBaselineAbsErr / testSet.length).toFixed(6));
  const method: 'ridge' | 'baseline' =
    maeModel < maeBaseline ? 'ridge' : 'baseline';

  const trainMs = Math.max(1, Math.round(performance.now() - startMs));
  const modelBytes = Buffer.byteLength(JSON.stringify(coefficients), 'utf8');

  return {
    coefficients,
    maeModel,
    maeBaseline,
    method,
    trainRows: trainSet.length,
    trainMs,
    trainedUntil,
    modelBytes,
  };
}
