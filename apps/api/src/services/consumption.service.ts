import { db } from '../config/db.js';
import {
  bulkInsertConsumptions,
  createConsumption,
  deleteConsumption,
  findExistingConsumptionDates,
  listConsumptionsPaginated,
  updateConsumption,
  type Consumption,
} from '../repositories/consumption.repository.js';
import { requireInstallationForUser } from './installation.service.js';
import { getTodayIsoDate, isValidIsoDate } from '../utils/date.js';
import { AppError } from '../utils/response.js';

const MAX_CSV_BYTES = 1_048_576; // 1 MB

export interface CsvFailedRow {
  row: number;
  raw: string;
  reason: string;
}

export interface CsvImportResult {
  importedCount: number;
  failedCount: number;
  totalRows: number;
  failedRows: CsvFailedRow[];
}

function assertNotFutureDate(dateStr: string, today: string): void {
  if (!isValidIsoDate(dateStr)) {
    throw new AppError(400, 'INVALID_DATE', 'Tanggal tidak valid. Gunakan format YYYY-MM-DD.');
  }
  if (dateStr > today) {
    throw new AppError(
      400,
      'FUTURE_DATE_FORBIDDEN',
      'Tanggal konsumsi tidak boleh berada di masa depan.',
    );
  }
}

export async function getConsumptionsForUser(
  userId: number,
  options: { page: number; limit: number; month?: string },
): Promise<{
  items: Consumption[];
  pagination: { page: number; limit: number; total: number; totalPages: number };
}> {
  const installation = await requireInstallationForUser(userId);
  const { items, total } = await listConsumptionsPaginated(installation.id, options);
  const totalPages = Math.max(1, Math.ceil(total / options.limit));
  return {
    items,
    pagination: {
      page: options.page,
      limit: options.limit,
      total,
      totalPages,
    },
  };
}

export async function addConsumptionForUser(
  userId: number,
  input: { date: string; kwh: number },
): Promise<Consumption> {
  assertNotFutureDate(input.date, getTodayIsoDate());
  const installation = await requireInstallationForUser(userId);

  try {
    const item = await createConsumption({
      installationId: installation.id,
      date: input.date,
      kwh: Number(input.kwh.toFixed(3)),
    });
    await db('ai_cache').where({ user_id: userId }).delete();
    return item;
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'ER_DUP_ENTRY'
    ) {
      throw new AppError(
        409,
        'DUPLICATE_DATE',
        `Data konsumsi untuk tanggal ${input.date} sudah tercatat.`,
      );
    }
    throw err;
  }
}

export async function editConsumptionForUser(
  userId: number,
  id: number,
  input: { date: string; kwh: number },
): Promise<Consumption> {
  assertNotFutureDate(input.date, getTodayIsoDate());
  const installation = await requireInstallationForUser(userId);

  try {
    const updated = await updateConsumption({
      id,
      installationId: installation.id,
      date: input.date,
      kwh: Number(input.kwh.toFixed(3)),
    });
    if (!updated) {
      throw new AppError(
        404,
        'CONSUMPTION_NOT_FOUND',
        'Catatan konsumsi tidak ditemukan.',
      );
    }
    await db('ai_cache').where({ user_id: userId }).delete();
    return updated;
  } catch (err) {
    if (err instanceof AppError) throw err;
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'ER_DUP_ENTRY'
    ) {
      throw new AppError(
        409,
        'DUPLICATE_DATE',
        `Data konsumsi untuk tanggal ${input.date} sudah ada.`,
      );
    }
    throw err;
  }
}

export async function removeConsumptionForUser(
  userId: number,
  id: number,
): Promise<void> {
  const installation = await requireInstallationForUser(userId);
  const deleted = await deleteConsumption(id, installation.id);
  if (!deleted) {
    throw new AppError(
      404,
      'CONSUMPTION_NOT_FOUND',
      'Catatan konsumsi tidak ditemukan.',
    );
  }
  await db('ai_cache').where({ user_id: userId }).delete();
}

export async function importConsumptionsCsvForUser(
  userId: number,
  csvContent: string,
): Promise<CsvImportResult> {
  const byteSize = Buffer.byteLength(csvContent, 'utf8');
  if (byteSize === 0) {
    throw new AppError(400, 'EMPTY_CSV', 'File CSV kosong.');
  }
  if (byteSize > MAX_CSV_BYTES) {
    throw new AppError(
      413,
      'CSV_TOO_LARGE',
      'Ukuran file CSV melebihi batas maksimal 1 MB.',
    );
  }

  const installation = await requireInstallationForUser(userId);
  const cleaned = csvContent.replace(/^\uFEFF/, '');
  const rawLines = cleaned.split(/\r?\n/);

  // Find first non-empty line as header
  let headerIdx = -1;
  for (let i = 0; i < rawLines.length; i++) {
    if ((rawLines[i] ?? '').trim().length > 0) {
      headerIdx = i;
      break;
    }
  }

  if (headerIdx === -1) {
    throw new AppError(400, 'EMPTY_CSV', 'File CSV tidak memiliki data.');
  }

  const headerCols = (rawLines[headerIdx] ?? '')
    .split(',')
    .map((c) => c.trim().replace(/^"|"$/g, '').toLowerCase());

  if (
    headerCols.length !== 2 ||
    headerCols[0] !== 'date' ||
    headerCols[1] !== 'kwh'
  ) {
    throw new AppError(
      400,
      'INVALID_CSV_HEADER',
      'Header CSV harus tepat berupa: date,kwh',
    );
  }

  const today = getTodayIsoDate();
  const seenDatesInCsv = new Set<string>();
  const candidates: Array<{ row: number; raw: string; date: string; kwh: number }> = [];
  const failedRows: CsvFailedRow[] = [];
  let totalRows = 0;

  for (let i = headerIdx + 1; i < rawLines.length; i++) {
    const line = rawLines[i] ?? '';
    if (line.trim().length === 0) {
      continue;
    }

    totalRows += 1;
    const rowNumber = i + 1;
    const cols = line.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));

    if (cols.length !== 2) {
      failedRows.push({
        row: rowNumber,
        raw: line.slice(0, 120),
        reason: 'Jumlah kolom harus 2 (date,kwh).',
      });
      continue;
    }

    const dateStr = cols[0] ?? '';
    const kwhStr = cols[1] ?? '';

    if (!isValidIsoDate(dateStr)) {
      failedRows.push({
        row: rowNumber,
        raw: line.slice(0, 120),
        reason: 'Format tanggal tidak valid (harus YYYY-MM-DD).',
      });
      continue;
    }

    if (dateStr > today) {
      failedRows.push({
        row: rowNumber,
        raw: line.slice(0, 120),
        reason: 'Tanggal tidak boleh berada di masa depan.',
      });
      continue;
    }

    if (kwhStr.length === 0) {
      failedRows.push({
        row: rowNumber,
        raw: line.slice(0, 120),
        reason: 'Nilai kWh kosong.',
      });
      continue;
    }

    const kwh = Number(kwhStr);
    if (!Number.isFinite(kwh) || kwh < 0 || kwh > 10_000) {
      failedRows.push({
        row: rowNumber,
        raw: line.slice(0, 120),
        reason: 'Nilai kWh harus angka di antara 0 dan 10.000.',
      });
      continue;
    }

    if (seenDatesInCsv.has(dateStr)) {
      failedRows.push({
        row: rowNumber,
        raw: line.slice(0, 120),
        reason: `Tanggal ${dateStr} duplikat di dalam CSV.`,
      });
      continue;
    }

    seenDatesInCsv.add(dateStr);
    candidates.push({
      row: rowNumber,
      raw: line.slice(0, 120),
      date: dateStr,
      kwh: Number(kwh.toFixed(3)),
    });
  }

  const existingDates = await findExistingConsumptionDates(
    installation.id,
    candidates.map((c) => c.date),
  );

  const toInsert: Array<{ date: string; kwh: number }> = [];
  for (const item of candidates) {
    if (existingDates.has(item.date)) {
      failedRows.push({
        row: item.row,
        raw: item.raw,
        reason: `Tanggal ${item.date} sudah tersimpan di database.`,
      });
      continue;
    }
    toInsert.push({ date: item.date, kwh: item.kwh });
  }

  const importedCount = await bulkInsertConsumptions(installation.id, toInsert);
  if (importedCount > 0) {
    await db('ai_cache').where({ user_id: userId }).delete();
  }

  failedRows.sort((a, b) => a.row - b.row);

  return {
    importedCount,
    failedCount: failedRows.length,
    totalRows,
    failedRows,
  };
}
