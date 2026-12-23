export interface SafeUser {
  id: number;
  name: string;
  email: string;
  isDemo: boolean;
  createdAt: string;
}

export interface Installation {
  id: number;
  userId: number;
  name: string;
  latitude: number;
  longitude: number;
  capacityKwp: number;
  performanceRatio: number;
  emissionFactor: number;
  createdAt: string;
  updatedAt: string;
}

export interface AuthMeResponse {
  user: SafeUser;
  installation: Installation | null;
}

export interface WeatherDaily {
  id: number;
  installationId: number;
  date: string;
  ghi: number | null;
  tempC: number | null;
}

export interface WeatherOverview {
  installation: Installation;
  summary: {
    totalDays: number;
    earliestDate: string | null;
    latestDate: string | null;
  };
  recent: WeatherDaily[];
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

export interface Consumption {
  id: number;
  installationId: number;
  date: string;
  kwh: number;
  createdAt: string;
  updatedAt: string;
}

export interface ConsumptionListResponse {
  items: Consumption[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface CsvImportResult {
  importedCount: number;
  failedCount: number;
  totalRows: number;
  failedRows: Array<{
    row: number;
    raw: string;
    reason: string;
  }>;
}

export interface DailyEnergyPoint {
  date: string;
  ghi: number;
  tempC: number | null;
  productionKwh: number;
  consumptionKwh: number;
  selfConsumedKwh: number;
  avoidedEmissionKg: number;
}

export interface DashboardResult {
  installation: Installation;
  days: 7 | 30 | 90;
  window: {
    startDate: string;
    endDate: string;
  } | null;
  summary: {
    matchedDays: number;
    weatherDaysInWindow: number;
    consumptionDaysInWindow: number;
    totalProductionKwh: number;
    totalConsumptionKwh: number;
    totalSelfConsumedKwh: number;
    coveragePercent: number;
    avoidedEmissionKg: number;
  };
  series: DailyEnergyPoint[];
  upperBoundNote: string;
}

export interface MonthlyReportResult {
  installation: Installation;
  month: string;
  availableMonths: string[];
  summary: {
    matchedDays: number;
    weatherDays: number;
    consumptionDays: number;
    totalProductionKwh: number;
    totalConsumptionKwh: number;
    totalSelfConsumedKwh: number;
    coveragePercent: number;
    avoidedEmissionKg: number;
  };
  daily: DailyEnergyPoint[];
  upperBoundNote: string;
}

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

export interface LatestForecastStatus {
  forecast: ForecastViewModel | null;
  validRowCount: number;
  minRequiredRows: number;
  weatherLatestDate: string | null;
}

export interface AiRecommendationItem {
  title: string;
  reason: string;
  action: string;
}

export interface AiQuotaInfo {
  usedToday: number;
  limitDaily: number;
  remainingToday: number;
}

export interface AiRecommendationsResponse {
  source: 'ai' | 'cache' | 'fallback';
  label: string;
  recommendations: AiRecommendationItem[];
  tokens: number;
  quota: AiQuotaInfo;
  warning?: string;
}

export interface AiChatResponse {
  reply: string;
  tokens: number;
  quota: AiQuotaInfo;
}

export interface AiStatusResponse extends AiQuotaInfo {
  cacheHitsToday: number;
  tokensToday: number;
}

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





