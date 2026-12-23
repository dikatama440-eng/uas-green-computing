const FORMULA_INJECTION_PREFIX = /^[\s\t\r]*[=+\-@]/;

export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) {
    return '';
  }

  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }

  let safe = value.replace(/\r\n/g, ' ').replace(/[\r\n]/g, ' ');
  if (FORMULA_INJECTION_PREFIX.test(safe)) {
    safe = `'${safe}`;
  }

  if (safe.includes(',') || safe.includes('"') || safe.includes('\t')) {
    return `"${safe.replaceAll('"', '""')}"`;
  }

  return safe;
}

export function buildCsvDocument(
  headers: string[],
  rows: Array<Array<string | number | null | undefined>>,
): string {
  const headerLine = headers.map((h) => sanitizeCsvCell(h)).join(',');
  const bodyLines = rows.map((row) =>
    row.map((cell) => sanitizeCsvCell(cell)).join(','),
  );
  return [headerLine, ...bodyLines].join('\r\n');
}
