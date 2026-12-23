import { db } from '../config/db.js';

interface ConsumptionRow {
  id: number;
  installation_id: number;
  date: string;
  kwh: string | number;
  created_at: string;
  updated_at: string;
}

export interface Consumption {
  id: number;
  installationId: number;
  date: string;
  kwh: number;
  createdAt: string;
  updatedAt: string;
}

function mapConsumption(row: ConsumptionRow): Consumption {
  return {
    id: Number(row.id),
    installationId: Number(row.installation_id),
    date: String(row.date).slice(0, 10),
    kwh: Number(row.kwh),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function listConsumptionsPaginated(
  installationId: number,
  options: { page: number; limit: number; month?: string },
): Promise<{ items: Consumption[]; total: number }> {
  const baseQuery = db<ConsumptionRow>('consumptions').where({
    installation_id: installationId,
  });

  if (options.month) {
    baseQuery.andWhere('date', '>=', `${options.month}-01`).andWhere(
      'date',
      '<',
      getNextMonthStart(options.month),
    );
  }

  const countResult = await baseQuery
    .clone()
    .count<{ total: string | number }>('id as total')
    .first();
  const total = Number(countResult?.total ?? 0);

  const offset = (options.page - 1) * options.limit;
  const rows = await baseQuery
    .clone()
    .orderBy('date', 'desc')
    .limit(options.limit)
    .offset(offset);

  return {
    items: rows.map(mapConsumption),
    total,
  };
}

function getNextMonthStart(month: string): string {
  const [yStr, mStr] = month.split('-');
  const year = Number(yStr);
  const mon = Number(mStr);
  if (mon === 12) {
    return `${year + 1}-01-01`;
  }
  return `${year}-${String(mon + 1).padStart(2, '0')}-01`;
}

export async function createConsumption(input: {
  installationId: number;
  date: string;
  kwh: number;
}): Promise<Consumption> {
  const [insertedId] = await db('consumptions').insert({
    installation_id: input.installationId,
    date: input.date,
    kwh: input.kwh,
  });

  const row = await db<ConsumptionRow>('consumptions')
    .where({ id: Number(insertedId), installation_id: input.installationId })
    .first();
  if (!row) {
    throw new Error('Gagal membaca catatan konsumsi yang baru disimpan.');
  }
  return mapConsumption(row);
}

export async function updateConsumption(input: {
  id: number;
  installationId: number;
  date: string;
  kwh: number;
}): Promise<Consumption | null> {
  const affected = await db('consumptions')
    .where({ id: input.id, installation_id: input.installationId })
    .update({
      date: input.date,
      kwh: input.kwh,
      updated_at: db.fn.now(),
    });

  if (affected === 0) {
    return null;
  }

  const row = await db<ConsumptionRow>('consumptions')
    .where({ id: input.id, installation_id: input.installationId })
    .first();
  return row ? mapConsumption(row) : null;
}

export async function deleteConsumption(
  id: number,
  installationId: number,
): Promise<boolean> {
  const affected = await db('consumptions')
    .where({ id, installation_id: installationId })
    .delete();
  return affected > 0;
}

export async function findExistingConsumptionDates(
  installationId: number,
  dates: string[],
): Promise<Set<string>> {
  if (dates.length === 0) return new Set();
  const rows = await db<ConsumptionRow>('consumptions')
    .select('date')
    .where({ installation_id: installationId })
    .whereIn('date', dates);

  return new Set(rows.map((r) => String(r.date).slice(0, 10)));
}

export async function bulkInsertConsumptions(
  installationId: number,
  entries: Array<{ date: string; kwh: number }>,
): Promise<number> {
  if (entries.length === 0) return 0;

  const chunkSize = 300;
  let inserted = 0;

  await db.transaction(async (trx) => {
    for (let i = 0; i < entries.length; i += chunkSize) {
      const chunk = entries.slice(i, i + chunkSize).map((item) => ({
        installation_id: installationId,
        date: item.date,
        kwh: item.kwh,
      }));
      await trx('consumptions').insert(chunk);
      inserted += chunk.length;
    }
  });

  return inserted;
}
