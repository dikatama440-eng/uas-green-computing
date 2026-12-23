import { db } from '../config/db.js';
import type { Installation } from '../repositories/installation.repository.js';
import { getWeatherSummary } from '../repositories/weather.repository.js';
import { addDaysIsoDate } from '../utils/date.js';
import {
  aggregateEnergyMetrics,
  calculateAvoidedEmissionKg,
  calculateCoveragePercent,
  roundTo,
  type DailyEnergyPoint,
} from '../utils/solarFormulas.js';
import { requireInstallationForUser } from './installation.service.js';

export type DashboardDays = 7 | 30 | 90;

export interface DashboardSummary {
  matchedDays: number;
  weatherDaysInWindow: number;
  consumptionDaysInWindow: number;
  totalProductionKwh: number;
  totalConsumptionKwh: number;
  totalSelfConsumedKwh: number;
  coveragePercent: number;
  avoidedEmissionKg: number;
}

export interface DashboardResult {
  installation: Installation;
  days: DashboardDays;
  window: {
    startDate: string;
    endDate: string;
  } | null;
  summary: DashboardSummary;
  series: DailyEnergyPoint[];
  upperBoundNote: string;
}

const UPPER_BOUND_NOTE =
  'Tanpa data per jam, nilai energi terpakai dan cakupan surya adalah batas atas, bukan nilai aktual.';

export async function getDashboardForUser(
  userId: number,
  days: DashboardDays,
): Promise<DashboardResult> {
  const installation = await requireInstallationForUser(userId);
  const weatherSummary = await getWeatherSummary(installation.id);

  if (!weatherSummary.latestDate) {
    return {
      installation,
      days,
      window: null,
      summary: {
        matchedDays: 0,
        weatherDaysInWindow: 0,
        consumptionDaysInWindow: 0,
        totalProductionKwh: 0,
        totalConsumptionKwh: 0,
        totalSelfConsumedKwh: 0,
        coveragePercent: 0,
        avoidedEmissionKg: 0,
      },
      series: [],
      upperBoundNote: UPPER_BOUND_NOTE,
    };
  }

  const endDate = weatherSummary.latestDate;
  const startDate = addDaysIsoDate(endDate, -(days - 1));

  const [sqlAggRow, weatherCountRow, consCountRow, joinedRows] = await Promise.all([
    db('weather_daily as w')
      .innerJoin('consumptions as c', function joinOn() {
        this.on('w.installation_id', '=', 'c.installation_id').andOn(
          'w.date',
          '=',
          'c.date',
        );
      })
      .where('w.installation_id', installation.id)
      .whereNotNull('w.ghi')
      .andWhere('w.date', '>=', startDate)
      .andWhere('w.date', '<=', endDate)
      .select(
        db.raw('COUNT(*) AS matched_days'),
        db.raw(
          'COALESCE(SUM(w.ghi * ? * ?), 0) AS total_prod',
          [installation.capacityKwp, installation.performanceRatio],
        ),
        db.raw('COALESCE(SUM(c.kwh), 0) AS total_cons'),
        db.raw(
          'COALESCE(SUM(LEAST(w.ghi * ? * ?, c.kwh)), 0) AS total_self',
          [installation.capacityKwp, installation.performanceRatio],
        ),
      )
      .first(),
    db('weather_daily')
      .where({ installation_id: installation.id })
      .whereNotNull('ghi')
      .andWhere('date', '>=', startDate)
      .andWhere('date', '<=', endDate)
      .count<{ total: string | number }>('id as total')
      .first(),
    db('consumptions')
      .where({ installation_id: installation.id })
      .andWhere('date', '>=', startDate)
      .andWhere('date', '<=', endDate)
      .count<{ total: string | number }>('id as total')
      .first(),
    db('weather_daily as w')
      .innerJoin('consumptions as c', function joinOn() {
        this.on('w.installation_id', '=', 'c.installation_id').andOn(
          'w.date',
          '=',
          'c.date',
        );
      })
      .where('w.installation_id', installation.id)
      .whereNotNull('w.ghi')
      .andWhere('w.date', '>=', startDate)
      .andWhere('w.date', '<=', endDate)
      .orderBy('w.date', 'asc')
      .select('w.date', 'w.ghi', 'w.temp_c', 'c.kwh as consumption_kwh'),
  ]);

  const seriesResult = aggregateEnergyMetrics(
    (
      joinedRows as Array<{
        date: string;
        ghi: string | number;
        temp_c: string | number | null;
        consumption_kwh: string | number;
      }>
    ).map((r) => ({
      date: String(r.date).slice(0, 10),
      ghi: Number(r.ghi),
      tempC: r.temp_c === null ? null : Number(r.temp_c),
      consumptionKwh: Number(r.consumption_kwh),
    })),
    {
      capacityKwp: installation.capacityKwp,
      performanceRatio: installation.performanceRatio,
      emissionFactor: installation.emissionFactor,
    },
  );

  const agg = sqlAggRow as
    | {
        matched_days?: string | number;
        total_prod?: string | number;
        total_cons?: string | number;
        total_self?: string | number;
      }
    | undefined;

  const totalProd = Number(agg?.total_prod ?? 0);
  const totalCons = Number(agg?.total_cons ?? 0);
  const totalSelf = Number(agg?.total_self ?? 0);

  return {
    installation,
    days,
    window: { startDate, endDate },
    summary: {
      matchedDays: Number(agg?.matched_days ?? 0),
      weatherDaysInWindow: Number(weatherCountRow?.total ?? 0),
      consumptionDaysInWindow: Number(consCountRow?.total ?? 0),
      totalProductionKwh: roundTo(totalProd, 3),
      totalConsumptionKwh: roundTo(totalCons, 3),
      totalSelfConsumedKwh: roundTo(totalSelf, 3),
      coveragePercent: roundTo(
        calculateCoveragePercent(totalSelf, totalCons),
        2,
      ),
      avoidedEmissionKg: roundTo(
        calculateAvoidedEmissionKg(totalSelf, installation.emissionFactor),
        3,
      ),
    },
    series: seriesResult.daily,
    upperBoundNote: UPPER_BOUND_NOTE,
  };
}
