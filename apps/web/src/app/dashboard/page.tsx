'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type { DashboardResult } from '@/lib/types';

const EnergyComparisonChart = dynamic(
  () => import('@/components/EnergyComparisonChart'),
  {
    ssr: false,
    loading: () => <LoadingState label="Memuat grafik produksi vs konsumsi..." />,
  },
);

const DAY_OPTIONS: Array<7 | 30 | 90> = [7, 30, 90];

function DashboardContent() {
  const [days, setDays] = useState<7 | 30 | 90>(30);
  const [data, setData] = useState<DashboardResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (selectedDays: 7 | 30 | 90) => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<DashboardResult>(
        `/api/dashboard?days=${selectedDays}`,
      );
      setData(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<DashboardResult>(`/api/dashboard?days=${days}`)
      .then((res) => {
        if (!active) return;
        setData(res);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Gagal memuat ringkasan dashboard.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [days]);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 shadow-sm">
        <div>
          <p className="text-xs font-medium text-ink-muted">
            Rentang Analisis (dihitung mundur dari tanggal data cuaca terakhir)
          </p>
          {data?.window ? (
            <p className="mt-0.5 text-sm font-semibold tabular-nums text-ink">
              {data.window.startDate} s.d. {data.window.endDate} (
              {data.summary.matchedDays} hari memiliki cuaca &amp; konsumsi)
            </p>
          ) : null}
        </div>
        <div role="group" aria-label="Filter rentang hari" className="flex gap-2">
          {DAY_OPTIONS.map((option) => (
            <button
              key={option}
              type="button"
              onClick={() => setDays(option)}
              aria-pressed={days === option}
              className={`min-h-10 rounded-lg px-3.5 py-2 text-xs font-semibold transition ${
                days === option
                  ? 'bg-solar text-white'
                  : 'border border-border bg-surface-muted text-ink hover:bg-border/50'
              }`}
            >
              {option} Hari
            </button>
          ))}
        </div>
      </div>

      {loading ? (
        <LoadingState label="Menghitung ringkasan produksi dan konsumsi..." />
      ) : error ? (
        <ErrorState
          title="Gagal memuat dashboard"
          message={error}
          onRetry={() => void loadDashboard(days)}
        />
      ) : !data || !data.window ? (
        <EmptyState
          title="Data cuaca belum disinkronkan"
          description="Sinkronkan data cuaca historis NASA POWER dan catat konsumsi listrik Anda di menu Data & Cuaca agar ringkasan dan grafik dapat dihitung."
          actionHref="/data"
          actionLabel="Buka Data & Cuaca"
        />
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Estimasi Produksi Surya
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-solar">
                {data.summary.totalProductionKwh.toFixed(2)} kWh
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Rumus: {data.installation.capacityKwp} kWp x GHI x{' '}
                {data.installation.performanceRatio} PR
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Konsumsi Listrik Tercatat
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {data.summary.totalConsumptionKwh.toFixed(2)} kWh
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Dari {data.summary.matchedDays} hari lengkap
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Cakupan Surya (Batas Atas)
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {data.summary.coveragePercent.toFixed(1)}%
              </p>
              <p className="mt-1 text-xs tabular-nums text-ink-muted">
                Energi terpakai batas atas:{' '}
                {data.summary.totalSelfConsumedKwh.toFixed(2)} kWh
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Potensi Emisi Terhindar
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-solar">
                {data.summary.avoidedEmissionKg.toFixed(2)} kgCO2
              </p>
              <p className="mt-1 text-xs tabular-nums text-ink-muted">
                Faktor emisi: {data.installation.emissionFactor} kgCO2/kWh
              </p>
            </article>
          </div>

          <div className="rounded-xl border border-border bg-surface-muted px-4 py-3 text-xs leading-relaxed text-ink-muted">
            <span className="font-semibold text-ink">Catatan Metodologi: </span>
            {data.upperBoundNote} Hanya hari yang memiliki data cuaca DAN konsumsi
            yang dihitung ({data.summary.matchedDays} hari dari{' '}
            {data.summary.weatherDaysInWindow} hari cuaca dan{' '}
            {data.summary.consumptionDaysInWindow} hari konsumsi pada rentang ini).
            Faktor emisi 0,87 kgCO2/kWh mengacu pada combined margin ex-post grid
            Jawa-Madura-Bali tahun 2019 (ESDM).
          </div>

          {data.series.length === 0 ? (
            <EmptyState
              title="Belum ada hari yang cocok antara cuaca dan konsumsi"
              description="Pada rentang tanggal cuaca terakhir ini belum ada catatan konsumsi yang beririsan tanggal. Tambahkan atau impor data konsumsi agar grafik dapat ditampilkan."
              actionHref="/data"
              actionLabel="Input Data Konsumsi"
            />
          ) : (
            <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-ink">
                    Grafik Estimasi Produksi vs Konsumsi Harian
                  </h2>
                  <p className="text-xs text-ink-muted">
                    Perbandingan harian pada hari yang memiliki data cuaca dan konsumsi.
                  </p>
                </div>
                <Link
                  href="/prediksi"
                  className="text-xs font-semibold text-solar hover:underline"
                >
                  Lihat Prediksi Hari Berikutnya
                </Link>
              </div>
              <EnergyComparisonChart data={data.series} />
            </section>
          )}
        </>
      )}
    </div>
  );
}

export default function DashboardPage() {
  return (
    <AppShell
      title="Dashboard Energi Surya"
      subtitle="Ringkasan estimasi produksi panel surya, konsumsi listrik rumah, cakupan, dan potensi emisi terhindar."
    >
      {({ auth }) =>
        auth.installation ? (
          <DashboardContent />
        ) : (
          <EmptyState
            title="Profil instalasi belum diatur"
            description="Lengkapi informasi lokasi dan kapasitas kWp panel surya Anda di Pengaturan terlebih dahulu."
            actionHref="/pengaturan"
            actionLabel="Atur Profil Instalasi"
          />
        )
      }
    </AppShell>
  );
}
