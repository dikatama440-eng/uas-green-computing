import { db } from '../config/db.js';
import type { Installation } from '../repositories/installation.repository.js';
import { buildCsvDocument } from '../utils/csv.js';
import { getTodayIsoDate } from '../utils/date.js';
import {
  aggregateEnergyMetrics,
  type DailyEnergyPoint,
} from '../utils/solarFormulas.js';
import { requireInstallationForUser } from './installation.service.js';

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

function getMonthBounds(month: string): { startDate: string; nextMonthStart: string } {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const mon = Number(mStr);
  const startDate = `${month}-01`;
  const nextMonthStart =
    mon === 12
      ? `${year + 1}-01-01`
      : `${year}-${String(mon + 1).padStart(2, '0')}-01`;
  return { startDate, nextMonthStart };
}

export async function getMonthlyReportForUser(
  userId: number,
  requestedMonth?: string,
): Promise<MonthlyReportResult> {
  const installation = await requireInstallationForUser(userId);
  const month = requestedMonth ?? getTodayIsoDate().slice(0, 7);
  const { startDate, nextMonthStart } = getMonthBounds(month);

  const [joinedRows, weatherCountRow, consCountRow, weatherMonths, consMonths] =
    await Promise.all([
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
        .andWhere('w.date', '<', nextMonthStart)
        .orderBy('w.date', 'asc')
        .select('w.date', 'w.ghi', 'w.temp_c', 'c.kwh as consumption_kwh'),
      db('weather_daily')
        .where({ installation_id: installation.id })
        .whereNotNull('ghi')
        .andWhere('date', '>=', startDate)
        .andWhere('date', '<', nextMonthStart)
        .count<{ total: string | number }>('id as total')
        .first(),
      db('consumptions')
        .where({ installation_id: installation.id })
        .andWhere('date', '>=', startDate)
        .andWhere('date', '<', nextMonthStart)
        .count<{ total: string | number }>('id as total')
        .first(),
      db('weather_daily')
        .where({ installation_id: installation.id })
        .select(db.raw("DISTINCT DATE_FORMAT(date, '%Y-%m') AS ym"))
        .orderBy('ym', 'desc')
        .limit(36),
      db('consumptions')
        .where({ installation_id: installation.id })
        .select(db.raw("DISTINCT DATE_FORMAT(date, '%Y-%m') AS ym"))
        .orderBy('ym', 'desc')
        .limit(36),
    ]);

  const monthSet = new Set<string>();
  for (const row of weatherMonths as Array<{ ym?: string }>) {
    if (row.ym) monthSet.add(row.ym);
  }
  for (const row of consMonths as Array<{ ym?: string }>) {
    if (row.ym) monthSet.add(row.ym);
  }

  const aggregated = aggregateEnergyMetrics(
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

  return {
    installation,
    month,
    availableMonths: [...monthSet].sort().reverse(),
    summary: {
      matchedDays: aggregated.matchedDays,
      weatherDays: Number(weatherCountRow?.total ?? 0),
      consumptionDays: Number(consCountRow?.total ?? 0),
      totalProductionKwh: aggregated.totalProductionKwh,
      totalConsumptionKwh: aggregated.totalConsumptionKwh,
      totalSelfConsumedKwh: aggregated.totalSelfConsumedKwh,
      coveragePercent: aggregated.coveragePercent,
      avoidedEmissionKg: aggregated.avoidedEmissionKg,
    },
    daily: aggregated.daily,
    upperBoundNote:
      'Tanpa data per jam, nilai energi terpakai dan cakupan surya adalah batas atas, bukan nilai aktual.',
  };
}

export async function exportMonthlyReportCsvForUser(
  userId: number,
  requestedMonth?: string,
): Promise<{ filename: string; csv: string }> {
  const report = await getMonthlyReportForUser(userId, requestedMonth);

  const headers = [
    'Instalasi',
    'Bulan',
    'Tanggal',
    'GHI (kWh/m2/hari)',
    'Estimasi Produksi (kWh)',
    'Konsumsi Tercatat (kWh)',
    'Terpakai Batas Atas (kWh)',
    'Emisi Terhindar (kgCO2)',
  ];

  const rows: Array<Array<string | number>> = report.daily.map((d) => [
    report.installation.name,
    report.month,
    d.date,
    d.ghi,
    d.productionKwh,
    d.consumptionKwh,
    d.selfConsumedKwh,
    d.avoidedEmissionKg,
  ]);

  rows.push([
    report.installation.name,
    report.month,
    'TOTAL',
    '',
    report.summary.totalProductionKwh,
    report.summary.totalConsumptionKwh,
    report.summary.totalSelfConsumedKwh,
    report.summary.avoidedEmissionKg,
  ]);

  return {
    filename: `solarsmart-laporan-${report.month}.csv`,
    csv: buildCsvDocument(headers, rows),
  };
}
