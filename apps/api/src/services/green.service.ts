import { db } from '../config/db.js';
import { getTodayAiUsage, getUserAiTotals } from '../repositories/ai.repository.js';
import {
  findLatestForecast,
  findLatestForecastModel,
} from '../repositories/forecast.repository.js';
import { findInstallationByUserId } from '../repositories/installation.repository.js';
import { getWeatherSummary } from '../repositories/weather.repository.js';
import { AI_DAILY_QUOTA } from './ai.service.js';
import { roundTo } from '../utils/solarFormulas.js';

export interface GreenMetricsResult {
  installation: {
    id: number;
    name: string;
  } | null;
  model: {
    hasModel: boolean;
    method: 'ridge' | 'baseline' | null;
    trainMs: number | null;
    lastPredictionMs: number | null;
    coefficientsBytes: number | null;
    trainRows: number | null;
    maeModel: number | null;
    maeBaseline: number | null;
    trainedUntil: string | null;
    modelsTrainedCount: number;
  };
  ai: {
    totalRequests: number;
    totalCacheHits: number;
    totalTokens: number;
    cacheHitRatePercent: number;
    cacheEntriesCount: number;
    today: {
      date: string;
      requestCount: number;
      cacheHits: number;
      totalTokens: number;
      dailyLimit: number;
    };
  };
  dataEfficiency: {
    weatherDaysStored: number;
    consumptionRowsStored: number;
    forecastsStored: number;
  };
  measurementNote: string;
  practices: Array<{
    title: string;
    detail: string;
  }>;
}

export async function getGreenMetricsForUser(
  userId: number,
): Promise<GreenMetricsResult> {
  const [installation, aiTotals, todayUsage, aiCacheCountRow] = await Promise.all([
    findInstallationByUserId(userId),
    getUserAiTotals(userId),
    getTodayAiUsage(userId),
    db('ai_cache')
      .where({ user_id: userId })
      .count<{ total: string | number }>('id as total')
      .first(),
  ]);

  let modelMetrics: GreenMetricsResult['model'] = {
    hasModel: false,
    method: null,
    trainMs: null,
    lastPredictionMs: null,
    coefficientsBytes: null,
    trainRows: null,
    maeModel: null,
    maeBaseline: null,
    trainedUntil: null,
    modelsTrainedCount: 0,
  };

  let dataEfficiency: GreenMetricsResult['dataEfficiency'] = {
    weatherDaysStored: 0,
    consumptionRowsStored: 0,
    forecastsStored: 0,
  };

  if (installation) {
    const [
      latestModel,
      latestForecast,
      modelCountRow,
      weatherSummary,
      consCountRow,
      forecastCountRow,
    ] = await Promise.all([
      findLatestForecastModel(installation.id),
      findLatestForecast(installation.id),
      db('forecast_models')
        .where({ installation_id: installation.id })
        .count<{ total: string | number }>('id as total')
        .first(),
      getWeatherSummary(installation.id),
      db('consumptions')
        .where({ installation_id: installation.id })
        .count<{ total: string | number }>('id as total')
        .first(),
      db('forecasts')
        .where({ installation_id: installation.id })
        .count<{ total: string | number }>('id as total')
        .first(),
    ]);

    modelMetrics = {
      hasModel: latestModel !== null,
      method: latestModel?.method ?? null,
      trainMs: latestModel?.trainMs ?? null,
      lastPredictionMs: latestForecast?.latencyMs ?? null,
      coefficientsBytes: latestModel?.modelBytes ?? null,
      trainRows: latestModel?.trainRows ?? null,
      maeModel: latestModel?.maeModel ?? null,
      maeBaseline: latestModel?.maeBaseline ?? null,
      trainedUntil: latestModel?.trainedUntil ?? null,
      modelsTrainedCount: Number(modelCountRow?.total ?? 0),
    };

    dataEfficiency = {
      weatherDaysStored: weatherSummary.totalDays,
      consumptionRowsStored: Number(consCountRow?.total ?? 0),
      forecastsStored: Number(forecastCountRow?.total ?? 0),
    };
  }

  const totalAiAttempts = aiTotals.totalRequests + aiTotals.totalCacheHits;
  const cacheHitRatePercent =
    totalAiAttempts > 0
      ? roundTo((aiTotals.totalCacheHits / totalAiAttempts) * 100, 1)
      : 0;

  return {
    installation: installation
      ? { id: installation.id, name: installation.name }
      : null,
    model: modelMetrics,
    ai: {
      totalRequests: aiTotals.totalRequests,
      totalCacheHits: aiTotals.totalCacheHits,
      totalTokens: aiTotals.totalTokens,
      cacheHitRatePercent,
      cacheEntriesCount: Number(aiCacheCountRow?.total ?? 0),
      today: {
        date: todayUsage.date,
        requestCount: todayUsage.requestCount,
        cacheHits: todayUsage.cacheHits,
        totalTokens: todayUsage.totalTokens,
        dailyLimit: AI_DAILY_QUOTA,
      },
    },
    dataEfficiency,
    measurementNote:
      'Halaman ini hanya menampilkan metrik pengukuran nyata dari sistem. Angka emisi komputasi tidak ditampilkan karena konsumsi daya perangkat keras server/klien tidak diukur.',
    practices: [
      {
        title: 'Model Prediksi Ringan (Ridge Regression)',
        detail:
          'Persamaan normal 7 fitur ditulis langsung di TypeScript tanpa runtime ML berat dan hanya dilatih ulang jika tersedia minimal 30 hari data cuaca baru atau lokasi berubah.',
      },
      {
        title: 'Cache Respons AI Berbasis Hash SHA-256',
        detail:
          'Rekomendasi Groq di-cache berdasarkan hash ringkasan angka agregat, nama model, dan versi prompt sehingga permintaan berulang dengan data sama tidak memakai token tambahan.',
      },
      {
        title: 'Sinkronisasi Cuaca Inkremental',
        detail:
          'Pengambilan awal mengambil 3 tahun data NASA POWER dan sinkronisasi berikutnya hanya meminta tanggal setelah data terakhir yang sudah tersimpan.',
      },
      {
        title: 'Agregasi SQL, Paginasi, Tanpa Polling, & Lazy Chart',
        detail:
          'Ringkasan dashboard dihitung langsung di MySQL, tabel konsumsi dipaginasi, tidak ada interval polling latar belakang, dan komponen grafik Recharts dimuat dinamis saat dibuka.',
      },
    ],
  };
}
