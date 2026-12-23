'use client';

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type { ForecastViewModel, LatestForecastStatus } from '@/lib/types';

function ForecastContent() {
  const [status, setStatus] = useState<LatestForecastStatus | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const loadLatest = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<LatestForecastStatus>('/api/forecast/latest');
      setStatus(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat status prediksi.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<LatestForecastStatus>('/api/forecast/latest')
      .then((data) => {
        if (!active) return;
        setStatus(data);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Gagal memuat status prediksi.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleRunForecast() {
    setRunning(true);
    setActionError(null);
    try {
      const forecast = await apiFetch<ForecastViewModel>('/api/forecast', {
        method: 'POST',
      });
      setStatus((prev) =>
        prev
          ? { ...prev, forecast }
          : {
              forecast,
              validRowCount: forecast.trainRows,
              minRequiredRows: 180,
              weatherLatestDate: forecast.trainedUntil,
            },
      );
    } catch (err) {
      setActionError(
        err instanceof Error ? err.message : 'Gagal menjalankan prediksi.',
      );
    } finally {
      setRunning(false);
    }
  }

  if (loading) {
    return <LoadingState label="Memuat status model dan prediksi..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Gagal memuat halaman prediksi"
        message={error}
        onRetry={() => void loadLatest()}
      />
    );
  }

  if (!status) {
    return null;
  }

  const enoughData = status.validRowCount >= status.minRequiredRows;
  const forecast = status.forecast;

  return (
    <div className="space-y-5">
      <section className="flex flex-col justify-between gap-4 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:flex-row sm:items-center sm:p-6">
        <div>
          <h2 className="text-base font-semibold text-ink">
            Model Prediksi Radiasi (Ridge Regression)
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Ketersediaan data valid berurutan:{' '}
            <span className="font-semibold tabular-nums text-ink">
              {status.validRowCount} / {status.minRequiredRows} baris minimal
            </span>
            {status.weatherLatestDate
              ? ` (data cuaca terakhir: ${status.weatherLatestDate})`
              : ''}
            .
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRunForecast()}
          disabled={running || !enoughData}
          className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-solar px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-solar-hover disabled:cursor-not-allowed disabled:opacity-50"
        >
          {running ? 'Menghitung Prediksi...' : 'Hitung Prediksi Hari Berikutnya'}
        </button>
      </section>

      {actionError ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger"
        >
          {actionError}
        </div>
      ) : null}

      {!enoughData ? (
        <EmptyState
          title="Data cuaca belum cukup untuk melatih model"
          description={`Diperlukan minimal ${status.minRequiredRows} baris cuaca valid berurutan tanpa celah tanggal (saat ini tersedia ${status.validRowCount} baris). Sinkronkan data cuaca 3 tahun NASA POWER di menu Data & Cuaca terlebih dahulu.`}
          actionHref="/data"
          actionLabel="Sinkronkan Data Cuaca"
        />
      ) : !forecast ? (
        <EmptyState
          title="Belum ada hasil prediksi tersimpan"
          description="Data cuaca sudah memenuhi syarat minimal 180 baris valid. Klik tombol Hitung Prediksi Hari Berikutnya di atas untuk melatih model dan membuat prediksi."
        />
      ) : (
        <div className="space-y-5">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Tanggal Target Prediksi
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {forecast.targetDate}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Satu hari setelah data cuaca terakhir
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Prediksi Radiasi (GHI)
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-solar">
                {forecast.ghi.toFixed(2)} kWh/m2
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Metode aktif:{' '}
                {forecast.method === 'ridge'
                  ? 'Ridge Regression'
                  : 'Baseline (Rata-rata 7 Hari)'}
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Estimasi Produksi Surya
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-solar">
                {forecast.kwh.toFixed(2)} kWh
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Berdasarkan kapasitas kWp &amp; PR instalasi
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Perbandingan MAE Uji (20% Akhir)
              </p>
              <p className="mt-2 text-lg font-bold tabular-nums text-ink">
                Model: {forecast.maeModel.toFixed(4)}
              </p>
              <p className="mt-0.5 text-sm font-medium tabular-nums text-ink-muted">
                Baseline: {forecast.maeBaseline.toFixed(4)}
              </p>
            </article>
          </div>

          <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
            <h3 className="text-sm font-semibold text-ink">
              Evaluasi dan Efisiensi Model (Tanpa LLM)
            </h3>
            <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
              {forecast.reasonNote}
            </p>
            <dl className="mt-4 grid gap-3 text-xs sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-xl bg-surface-muted p-3">
                <dt className="text-ink-muted">Jumlah Baris Latih (80%)</dt>
                <dd className="mt-1 font-semibold tabular-nums text-ink">
                  {forecast.trainRows} baris
                </dd>
              </div>
              <div className="rounded-xl bg-surface-muted p-3">
                <dt className="text-ink-muted">Terakhir Dilatih Hingga</dt>
                <dd className="mt-1 font-semibold tabular-nums text-ink">
                  {forecast.trainedUntil}
                </dd>
              </div>
              <div className="rounded-xl bg-surface-muted p-3">
                <dt className="text-ink-muted">Waktu Latih / Prediksi</dt>
                <dd className="mt-1 font-semibold tabular-nums text-ink">
                  {forecast.trainMs} ms / {forecast.latencyMs} ms
                </dd>
              </div>
              <div className="rounded-xl bg-surface-muted p-3">
                <dt className="text-ink-muted">Ukuran Koefisien</dt>
                <dd className="mt-1 font-semibold tabular-nums text-ink">
                  {forecast.modelBytes} byte
                </dd>
              </div>
            </dl>
          </section>
        </div>
      )}
    </div>
  );
}

export default function PrediksiPage() {
  return (
    <AppShell
      title="Prediksi Radiasi & Produksi Surya"
      subtitle="Prediksi radiasi matahari harian dan estimasi kWh untuk hari berikutnya dengan Ridge regression."
    >
      {({ auth }) =>
        auth.installation ? (
          <ForecastContent />
        ) : (
          <EmptyState
            title="Profil instalasi belum diatur"
            description="Lengkapi lokasi dan kapasitas panel surya di Pengaturan sebelum menjalankan prediksi."
            actionHref="/pengaturan"
            actionLabel="Buka Pengaturan"
          />
        )
      }
    </AppShell>
  );
}
