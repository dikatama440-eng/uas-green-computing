import Link from 'next/link';

export function LoadingState({ label = 'Memuat data...' }: { label?: string }) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="flex flex-col items-center justify-center rounded-xl border border-border bg-surface p-8 text-center"
    >
      <div className="h-7 w-7 animate-spin rounded-full border-2 border-border border-t-solar" />
      <p className="mt-3 text-sm font-medium text-ink-muted">{label}</p>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionHref,
  actionLabel,
}: {
  title: string;
  description: string;
  actionHref?: string;
  actionLabel?: string;
}) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-surface p-6 text-center sm:p-8">
      <h2 className="text-base font-semibold text-ink">{title}</h2>
      <p className="mx-auto mt-2 max-w-lg text-sm text-ink-muted">{description}</p>
      {actionHref && actionLabel ? (
        <div className="mt-5">
          <Link
            href={actionHref}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-solar px-4 py-2 text-sm font-semibold text-white transition hover:bg-solar-hover"
          >
            {actionLabel}
          </Link>
        </div>
      ) : null}
    </div>
  );
}

export function ErrorState({
  title = 'Gagal memuat data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="rounded-xl border border-danger/30 bg-danger-soft/50 p-5 text-ink"
    >
      <h2 className="text-sm font-semibold text-danger">{title}</h2>
      <p className="mt-1 text-sm text-ink">{message}</p>
      {onRetry ? (
        <button
          type="button"
          onClick={onRetry}
          className="mt-3 inline-flex min-h-9 items-center justify-center rounded-lg border border-danger/40 bg-surface px-3.5 py-1.5 text-xs font-semibold text-danger transition hover:bg-danger-soft"
        >
          Coba Lagi
        </button>
      ) : null}
    </div>
  );
}

export function DataHonestyBanner() {
  return (
    <div className="no-print rounded-xl border border-amber/30 bg-amber-soft/50 px-4 py-3 text-xs leading-relaxed text-ink">
      <span className="font-semibold text-amber">Transparansi Data: </span>
      Produksi surya merupakan estimasi perhitungan dari data radiasi NASA POWER (tertunda
      beberapa hari), bukan hasil pembacaan sensor panel. Konsumsi listrik dicatat secara
      manual.
    </div>
  );
}
