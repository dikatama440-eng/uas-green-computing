export interface DailyMatchedInput {
  date: string;
  ghi: number | null;
  tempC?: number | null;
  consumptionKwh: number | null;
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

export interface AggregatedEnergySummary {
  matchedDays: number;
  totalProductionKwh: number;
  totalConsumptionKwh: number;
  totalSelfConsumedKwh: number;
  coveragePercent: number;
  avoidedEmissionKg: number;
  daily: DailyEnergyPoint[];
}

export function roundTo(value: number, decimals: number): number {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

/**
 * produksi_kwh = kwp * ghi * pr (ghi dalam kWh/m2/hari)
 */
export function calculateProductionKwh(
  capacityKwp: number,
  ghi: number,
  performanceRatio: number,
): number {
  if (capacityKwp <= 0 || ghi <= 0 || performanceRatio <= 0) {
    return 0;
  }
  return capacityKwp * ghi * performanceRatio;
}

/**
 * terpakai_kwh = min(produksi, konsumsi) per hari
 */
export function calculateSelfConsumedKwh(
  productionKwh: number,
  consumptionKwh: number,
): number {
  if (productionKwh <= 0 || consumptionKwh <= 0) {
    return 0;
  }
  return Math.min(productionKwh, consumptionKwh);
}

/**
 * cakupan = sum(terpakai) / sum(konsumsi) * 100
 * Konsumsi 0 mengembalikan 0 (tidak boleh pembagian dengan nol).
 */
export function calculateCoveragePercent(
  totalSelfConsumedKwh: number,
  totalConsumptionKwh: number,
): number {
  if (totalConsumptionKwh <= 0 || totalSelfConsumedKwh <= 0) {
    return 0;
  }
  return (totalSelfConsumedKwh / totalConsumptionKwh) * 100;
}

/**
 * emisi_terhindar_kg = sum(terpakai) * faktor_emisi
 */
export function calculateAvoidedEmissionKg(
  totalSelfConsumedKwh: number,
  emissionFactor: number,
): number {
  if (totalSelfConsumedKwh <= 0 || emissionFactor <= 0) {
    return 0;
  }
  return totalSelfConsumedKwh * emissionFactor;
}

/**
 * Menghitung ringkasan energi hanya untuk hari yang memiliki data cuaca (GHI valid) DAN konsumsi.
 */
export function aggregateEnergyMetrics(
  rows: DailyMatchedInput[],
  params: {
    capacityKwp: number;
    performanceRatio: number;
    emissionFactor: number;
  },
): AggregatedEnergySummary {
  const daily: DailyEnergyPoint[] = [];
  let sumProd = 0;
  let sumCons = 0;
  let sumSelf = 0;

  for (const row of rows) {
    if (
      row.ghi === null ||
      row.consumptionKwh === null ||
      !Number.isFinite(row.ghi) ||
      !Number.isFinite(row.consumptionKwh) ||
      row.ghi < 0 ||
      row.consumptionKwh < 0
    ) {
      continue;
    }

    const prod = calculateProductionKwh(
      params.capacityKwp,
      row.ghi,
      params.performanceRatio,
    );
    const self = calculateSelfConsumedKwh(prod, row.consumptionKwh);
    const emission = calculateAvoidedEmissionKg(self, params.emissionFactor);

    sumProd += prod;
    sumCons += row.consumptionKwh;
    sumSelf += self;

    daily.push({
      date: row.date,
      ghi: roundTo(row.ghi, 4),
      tempC: row.tempC !== undefined && row.tempC !== null ? roundTo(row.tempC, 2) : null,
      productionKwh: roundTo(prod, 3),
      consumptionKwh: roundTo(row.consumptionKwh, 3),
      selfConsumedKwh: roundTo(self, 3),
      avoidedEmissionKg: roundTo(emission, 3),
    });
  }

  const coverage = calculateCoveragePercent(sumSelf, sumCons);
  const totalEmission = calculateAvoidedEmissionKg(sumSelf, params.emissionFactor);

  return {
    matchedDays: daily.length,
    totalProductionKwh: roundTo(sumProd, 3),
    totalConsumptionKwh: roundTo(sumCons, 3),
    totalSelfConsumedKwh: roundTo(sumSelf, 3),
    coveragePercent: roundTo(coverage, 2),
    avoidedEmissionKg: roundTo(totalEmission, 3),
    daily,
  };
}
