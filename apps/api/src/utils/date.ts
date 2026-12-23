const JAKARTA_DATE_FORMATTER = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Jakarta',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTodayIsoDate(now: Date = new Date()): string {
  return JAKARTA_DATE_FORMATTER.format(now);
}

export function isValidIsoDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    return false;
  }
  const [yStr, mStr, dStr] = dateStr.split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

export function addDaysIsoDate(dateStr: string, deltaDays: number): string {
  const [yStr, mStr, dStr] = dateStr.split('-');
  const dt = new Date(Date.UTC(Number(yStr), Number(mStr) - 1, Number(dStr)));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

export function toNasaDate(isoDate: string): string {
  return isoDate.replaceAll('-', '');
}

export function fromNasaDate(nasaDate: string): string | null {
  if (!/^\d{8}$/.test(nasaDate)) return null;
  const iso = `${nasaDate.slice(0, 4)}-${nasaDate.slice(4, 6)}-${nasaDate.slice(6, 8)}`;
  return isValidIsoDate(iso) ? iso : null;
}

export function diffDaysIsoDate(startIso: string, endIso: string): number {
  const [sy, sm, sd] = startIso.split('-').map(Number);
  const [ey, em, ed] = endIso.split('-').map(Number);
  const startUtc = Date.UTC(sy ?? 0, (sm ?? 1) - 1, sd ?? 1);
  const endUtc = Date.UTC(ey ?? 0, (em ?? 1) - 1, ed ?? 1);
  return Math.round((endUtc - startUtc) / 86_400_000);
}
