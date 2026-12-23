import { db } from '../config/db.js';

export interface WeatherDailyRow {
  id: number;
  installation_id: number;
  date: string;
  ghi: string | number | null;
  temp_c: string | number | null;
  created_at: string;
}

export interface WeatherDaily {
  id: number;
  installationId: number;
  date: string;
  ghi: number | null;
  tempC: number | null;
}

function mapWeather(row: WeatherDailyRow): WeatherDaily {
  return {
    id: Number(row.id),
    installationId: Number(row.installation_id),
    date: String(row.date).slice(0, 10),
    ghi: row.ghi === null ? null : Number(row.ghi),
    tempC: row.temp_c === null ? null : Number(row.temp_c),
  };
}

export async function getWeatherSummary(installationId: number): Promise<{
  totalDays: number;
  earliestDate: string | null;
  latestDate: string | null;
}> {
  const row = await db('weather_daily')
    .where({ installation_id: installationId })
    .count<{ total: string | number }[]>('id as total')
    .min<{ earliest: string | null }[]>('date as earliest')
    .max<{ latest: string | null }[]>('date as latest')
    .first();

  const agg = row as
    | { total?: string | number; earliest?: string | null; latest?: string | null }
    | undefined;

  return {
    totalDays: Number(agg?.total ?? 0),
    earliestDate: agg?.earliest ? String(agg.earliest).slice(0, 10) : null,
    latestDate: agg?.latest ? String(agg.latest).slice(0, 10) : null,
  };
}

export async function listRecentWeather(
  installationId: number,
  limit = 14,
): Promise<WeatherDaily[]> {
  const rows = await db<WeatherDailyRow>('weather_daily')
    .where({ installation_id: installationId })
    .orderBy('date', 'desc')
    .limit(limit);

  return rows.map(mapWeather);
}

export async function listAllValidWeatherAsc(
  installationId: number,
): Promise<WeatherDaily[]> {
  const rows = await db<WeatherDailyRow>('weather_daily')
    .where({ installation_id: installationId })
    .orderBy('date', 'asc');

  return rows.map(mapWeather);
}

export async function upsertWeatherBatch(
  installationId: number,
  entries: Array<{ date: string; ghi: number | null; tempC: number | null }>,
): Promise<number> {
  if (entries.length === 0) return 0;

  const chunkSize = 300;
  let processed = 0;

  await db.transaction(async (trx) => {
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize).map((item) => ({
        installation_id: installationId,
        date: item.date,
        ghi: item.ghi,
        temp_c: item.tempC,
      }));

      await trx('weather_daily')
        .insert(chunk)
        .onConflict(['installation_id', 'date'])
        .merge(['ghi', 'temp_c']);

      processed += chunk.length;
    }
  });

  return processed;
}
