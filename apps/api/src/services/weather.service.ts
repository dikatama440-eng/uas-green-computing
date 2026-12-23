import { db } from '../config/db.js';
import { logger } from '../config/logger.js';
import type { Installation } from '../repositories/installation.repository.js';
import {
  getWeatherSummary,
  listRecentWeather,
  upsertWeatherBatch,
  type WeatherDaily,
} from '../repositories/weather.repository.js';
import { requireInstallationForUser } from './installation.service.js';
import {
  addDaysIsoDate,
  fromNasaDate,
  getTodayIsoDate,
  toNasaDate,
} from '../utils/date.js';
import { AppError } from '../utils/response.js';

export type FetchLike = typeof fetch;

interface NasaPowerResponse {
  properties?: {
    parameter?: {
      ALLSKY_SFC_SW_DWN?: Record<string, unknown>;
      T2M?: Record<string, unknown>;
    };
  };
}

export interface ParsedWeatherPoint {
  date: string;
  ghi: number | null;
  tempC: number | null;
}

const NASA_TIMEOUT_MS = 20_000;
const NASA_MAX_RETRIES = 2;
const THREE_YEARS_DAYS = 1095;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeNasaNumber(
  value: unknown,
  options: { allowNegative: boolean },
): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    return null;
  }
  // NASA POWER uses -999 (or -999.0) for missing/unavailable values.
  if (value <= -900) {
    return null;
  }
  if (!options.allowNegative && value < 0) {
    return null;
  }
  return Number(value.toFixed(4));
}

export function parseNasaPowerPayload(payload: NasaPowerResponse): ParsedWeatherPoint[] {
  const ghiMap = payload.properties?.parameter?.ALLSKY_SFC_SW_DWN ?? {};
  const tempMap = payload.properties?.parameter?.T2M ?? {};

  const allKeys = new Set([...Object.keys(ghiMap), ...Object.keys(tempMap)]);
  const sortedKeys = [...allKeys].sort();

  const points: ParsedWeatherPoint[] = [];
  for (const key of sortedKeys) {
    const isoDate = fromNasaDate(key);
    if (!isoDate) continue;

    const ghi = normalizeNasaNumber(ghiMap[key], { allowNegative: false });
    const tempC = normalizeNasaNumber(tempMap[key], { allowNegative: true });

    if (ghi === null && tempC === null) {
      continue;
    }

    points.push({ date: isoDate, ghi, tempC });
  }

  // Trim trailing days where GHI is missing so future incremental syncs can fill them once published.
  while (points.length > 0 && points[points.length - 1]?.ghi === null) {
    points.pop();
  }

  return points;
}

export async function fetchNasaPowerDaily(
  params: {
    latitude: number;
    longitude: number;
    startDate: string;
    endDate: string;
  },
  fetchFn: FetchLike = fetch,
): Promise<ParsedWeatherPoint[]> {
  const url = new URL('https://power.larc.nasa.gov/api/temporal/daily/point');
  url.searchParams.set('parameters', 'ALLSKY_SFC_SW_DWN,T2M');
  url.searchParams.set('community', 'RE');
  url.searchParams.set('latitude', String(params.latitude));
  url.searchParams.set('longitude', String(params.longitude));
  url.searchParams.set('start', toNasaDate(params.startDate));
  url.searchParams.set('end', toNasaDate(params.endDate));
  url.searchParams.set('format', 'JSON');

  let lastError: unknown;
  for (let attempt = 0; attempt <= NASA_MAX_RETRIES; attempt++) {
    try {
      const response = await fetchFn(url.toString(), {
        method: 'GET',
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(NASA_TIMEOUT_MS),
      });

      if (response.ok) {
        const json = (await response.json()) as NasaPowerResponse;
        return parseNasaPowerPayload(json);
      }

      const retryable = response.status === 429 || response.status >= 500;
      lastError = new Error(`NASA POWER HTTP ${response.status}`);
      if (!retryable || attempt === NASA_MAX_RETRIES) {
        throw lastError;
      }
    } catch (err) {
      lastError = err;
      if (attempt === NASA_MAX_RETRIES) {
        throw err;
      }
    }

    await sleep(500 * (attempt + 1));
  }

  throw lastError instanceof Error
    ? lastError
    : new Error('Gagal mengambil data NASA POWER.');
}

export interface WeatherSyncResult {
  synced: boolean;
  fromCache: boolean;
  alreadyUpToDate: boolean;
  requestedRange: { startDate: string; endDate: string } | null;
  savedCount: number;
  summary: {
    totalDays: number;
    earliestDate: string | null;
    latestDate: string | null;
  };
  recent: WeatherDaily[];
  warning?: string;
}

export async function getWeatherOverviewForUser(userId: number): Promise<{
  installation: Installation;
  summary: {
    totalDays: number;
    earliestDate: string | null;
    latestDate: string | null;
  };
  recent: WeatherDaily[];
}> {
  const installation = await requireInstallationForUser(userId);
  const [summary, recent] = await Promise.all([
    getWeatherSummary(installation.id),
    listRecentWeather(installation.id, 14),
  ]);
  return { installation, summary, recent };
}

export async function syncWeatherForUser(
  userId: number,
  options: { fetchFn?: FetchLike; today?: string } = {},
): Promise<WeatherSyncResult> {
  const installation = await requireInstallationForUser(userId);
  const existingSummary = await getWeatherSummary(installation.id);
  const endDate = options.today ?? getTodayIsoDate();

  const startDate = existingSummary.latestDate
    ? addDaysIsoDate(existingSummary.latestDate, 1)
    : addDaysIsoDate(endDate, -THREE_YEARS_DAYS);

  if (startDate > endDate) {
    const recent = await listRecentWeather(installation.id, 14);
    return {
      synced: true,
      fromCache: false,
      alreadyUpToDate: true,
      requestedRange: null,
      savedCount: 0,
      summary: existingSummary,
      recent,
    };
  }

  try {
    const points = await fetchNasaPowerDaily(
      {
        latitude: installation.latitude,
        longitude: installation.longitude,
        startDate,
        endDate,
      },
      options.fetchFn ?? fetch,
    );

    const savedCount = await upsertWeatherBatch(installation.id, points);
    if (savedCount > 0) {
      await db('ai_cache').where({ user_id: userId }).delete();
    }

    const [summary, recent] = await Promise.all([
      getWeatherSummary(installation.id),
      listRecentWeather(installation.id, 14),
    ]);

    return {
      synced: true,
      fromCache: false,
      alreadyUpToDate: false,
      requestedRange: { startDate, endDate },
      savedCount,
      summary,
      recent,
    };
  } catch (err) {
    logger.warn(
      {
        installationId: installation.id,
        errorName: err instanceof Error ? err.name : 'UnknownError',
        errorMessage: err instanceof Error ? err.message : String(err),
      },
      'Sinkronisasi NASA POWER gagal',
    );

    if (existingSummary.totalDays > 0) {
      const recent = await listRecentWeather(installation.id, 14);
      return {
        synced: false,
        fromCache: true,
        alreadyUpToDate: false,
        requestedRange: { startDate, endDate },
        savedCount: 0,
        summary: existingSummary,
        recent,
        warning:
          'Layanan NASA POWER sedang tidak dapat dijangkau. Menampilkan data cuaca cache yang sudah tersimpan.',
      };
    }

    throw new AppError(
      502,
      'WEATHER_UPSTREAM_ERROR',
      'Gagal mengambil data cuaca dari NASA POWER dan belum ada data cache tersimpan.',
    );
  }
}
