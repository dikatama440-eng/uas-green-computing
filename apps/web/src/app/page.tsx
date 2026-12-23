import Link from 'next/link';

export default function HomePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-4xl flex-col justify-center px-4 py-12 sm:px-6">
      <div className="rounded-2xl border border-border bg-surface p-6 shadow-sm sm:p-10">
        <p className="text-xs font-semibold uppercase tracking-wider text-solar">
          SolarSmart
        </p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-ink sm:text-4xl">
          Pemantauan, Prediksi, dan Rekomendasi Energi Panel Surya Atap Rumah
        </h1>
        <p className="mt-4 text-sm leading-relaxed text-ink-muted sm:text-base">
          Catat konsumsi listrik harian, estimasikan produksi energi surya berdasarkan
          data cuaca historis NASA POWER, hitung potensi pengurangan emisi karbon,
          dan dapatkan rekomendasi hemat energi berbasis data rumah Anda.
        </p>

        <div className="mt-6 rounded-xl border border-amber/30 bg-amber-soft/60 p-4 text-xs leading-relaxed text-ink sm:text-sm">
          <p className="font-semibold text-amber">Catatan Kejujuran Data</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-ink-muted">
            <li>Produksi surya adalah hasil estimasi matematis, bukan pengukuran sensor panel.</li>
            <li>Data konsumsi listrik diinput manual atau diimpor melalui CSV.</li>
            <li>Data radiasi dan suhu harian berasal dari NASA POWER dan memiliki jeda keterlambatan beberapa hari.</li>
          </ul>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <Link
            href="/login"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-solar px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-solar-hover"
          >
            Masuk
          </Link>
          <Link
            href="/register"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface px-5 py-2.5 text-sm font-semibold text-ink transition hover:bg-surface-muted"
          >
            Daftar Akun Baru
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border bg-surface-muted px-5 py-2.5 text-sm font-medium text-ink transition hover:bg-border/40"
          >
            Buka Dashboard
          </Link>
        </div>
      </div>
    </main>
  );
}
