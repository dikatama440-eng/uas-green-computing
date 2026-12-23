'use client';

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type { MonthlyReportResult } from '@/lib/types';

function getCurrentJakartaMonth(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
  }).format(new Date());
}

function ReportContent() {
  const [month, setMonth] = useState(getCurrentJakartaMonth());
  const [report, setReport] = useState<MonthlyReportResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [exportError, setExportError] = useState<string | null>(null);

  const loadReport = useCallback(async (targetMonth: string) => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<MonthlyReportResult>(
        `/api/reports/monthly?month=${encodeURIComponent(targetMonth)}`,
      );
      setReport(data);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal memuat laporan bulanan.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<MonthlyReportResult>(
      `/api/reports/monthly?month=${encodeURIComponent(month)}`,
    )
      .then((data) => {
        if (!active) return;
        setReport(data);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error ? err.message : 'Gagal memuat laporan bulanan.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [month]);

  async function handleDownloadCsv() {
    setExportError(null);
    try {
      const response = await fetch(
        `/api/reports/export?month=${encodeURIComponent(month)}`,
        {
          credentials: 'include',
          cache: 'no-store',
        },
      );
      if (!response.ok) {
        throw new Error('Gagal mengunduh berkas CSV laporan.');
      }
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `solarsmart-laporan-${month}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setExportError(
        err instanceof Error ? err.message : 'Gagal mengunduh CSV.',
      );
    }
  }

  return (
    <div className="space-y-5">
      <section className="no-print flex flex-wrap items-end justify-between gap-4 rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5">
        <div className="flex flex-wrap items-end gap-3">
          <div>
            <label
              htmlFor="report-month"
              className="block text-xs font-medium text-ink-muted"
            >
              Pilih Bulan Laporan
            </label>
            <input
              id="report-month"
              type="month"
              value={month}
              onChange={(e) => {
                if (e.target.value) setMonth(e.target.value);
              }}
              className="mt-1 block min-h-10 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm tabular-nums text-ink outline-none focus:border-solar"
            />
          </div>

          {report && report.availableMonths.length > 0 ? (
            <div>
              <label
                htmlFor="quick-month"
                className="block text-xs font-medium text-ink-muted"
              >
                Bulan dengan Data
              </label>
              <select
                id="quick-month"
                value={
                  report.availableMonths.includes(month) ? month : ''
                }
                onChange={(e) => {
                  if (e.target.value) setMonth(e.target.value);
                }}
                className="mt-1 block min-h-10 rounded-lg border border-border bg-surface px-3 py-1.5 text-sm tabular-nums text-ink outline-none focus:border-solar"
              >
                <option value="" disabled>
                  Pilih bulan tersedia
                </option>
                {report.availableMonths.map((ym) => (
                  <option key={ym} value={ym}>
                    {ym}
                  </option>
                ))}
              </select>
            </div>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void handleDownloadCsv()}
            className="inline-flex min-h-10 items-center justify-center rounded-lg bg-solar px-4 py-2 text-xs font-semibold text-white transition hover:bg-solar-hover"
          >
            Unduh CSV
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border bg-surface px-4 py-2 text-xs font-semibold text-ink transition hover:bg-surface-muted"
          >
            Cetak Laporan
          </button>
        </div>
      </section>

      {exportError ? (
        <div
          role="alert"
          className="rounded-lg border border-danger/30 bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger"
        >
          {exportError}
        </div>
      ) : null}

      {loading ? (
        <LoadingState label="Menyusun ringkasan laporan bulanan..." />
      ) : error ? (
        <ErrorState
          title="Gagal memuat laporan"
          message={error}
          onRetry={() => void loadReport(month)}
        />
      ) : !report ? null : (
        <div className="space-y-5 rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
          <div className="border-b border-border pb-4">
            <h2 className="text-lg font-bold text-ink">
              Laporan Energi Bulanan — {report.month}
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Instalasi: {report.installation.name} | Kapasitas:{' '}
              {report.installation.capacityKwp} kWp | Performance Ratio:{' '}
              {report.installation.performanceRatio} | Faktor Emisi:{' '}
              {report.installation.emissionFactor} kgCO2/kWh
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
            <div className="rounded-xl bg-surface-muted p-3.5">
              <p className="text-xs text-ink-muted">Hari Lengkap</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {report.summary.matchedDays} hari
              </p>
            </div>
            <div className="rounded-xl bg-surface-muted p-3.5">
              <p className="text-xs text-ink-muted">Estimasi Produksi</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-solar">
                {report.summary.totalProductionKwh.toFixed(2)} kWh
              </p>
            </div>
            <div className="rounded-xl bg-surface-muted p-3.5">
              <p className="text-xs text-ink-muted">Konsumsi Tercatat</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {report.summary.totalConsumptionKwh.toFixed(2)} kWh
              </p>
            </div>
            <div className="rounded-xl bg-surface-muted p-3.5">
              <p className="text-xs text-ink-muted">Cakupan (Batas Atas)</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-ink">
                {report.summary.coveragePercent.toFixed(1)}%
              </p>
            </div>
            <div className="rounded-xl bg-surface-muted p-3.5">
              <p className="text-xs text-ink-muted">Emisi Terhindar</p>
              <p className="mt-1 text-lg font-bold tabular-nums text-solar">
                {report.summary.avoidedEmissionKg.toFixed(2)} kgCO2
              </p>
            </div>
          </div>

          <p className="text-xs text-ink-muted">
            {report.upperBoundNote} Pada bulan ini tersedia {report.summary.weatherDays}{' '}
            hari data cuaca NASA POWER dan {report.summary.consumptionDays} hari catatan
            konsumsi.
          </p>

          {report.daily.length === 0 ? (
            <EmptyState
              title={`Tidak ada data beririsan untuk bulan ${report.month}`}
              description="Pastikan data cuaca NASA POWER dan catatan konsumsi listrik untuk bulan ini sudah tersedia di menu Data & Cuaca."
              actionHref="/data"
              actionLabel="Kelola Data"
            />
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs sm:text-sm">
                <thead className="border-b border-border text-ink-muted">
                  <tr>
                    <th className="py-2 pr-3 font-medium">Tanggal</th>
                    <th className="py-2 pr-3 font-medium">GHI (kWh/m2)</th>
                    <th className="py-2 pr-3 font-medium">Estimasi Produksi</th>
                    <th className="py-2 pr-3 font-medium">Konsumsi</th>
                    <th className="py-2 pr-3 font-medium">Terpakai (Batas Atas)</th>
                    <th className="py-2 font-medium">Emisi Terhindar</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border/60">
                  {report.daily.map((row) => (
                    <tr key={row.date}>
                      <td className="py-2 pr-3 tabular-nums">{row.date}</td>
                      <td className="py-2 pr-3 tabular-nums">
                        {row.ghi.toFixed(2)}
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {row.productionKwh.toFixed(2)} kWh
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {row.consumptionKwh.toFixed(2)} kWh
                      </td>
                      <td className="py-2 pr-3 tabular-nums">
                        {row.selfConsumedKwh.toFixed(2)} kWh
                      </td>
                      <td className="py-2 tabular-nums">
                        {row.avoidedEmissionKg.toFixed(2)} kgCO2
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function LaporanPage() {
  return (
    <AppShell
      title="Laporan Energi Bulanan"
      subtitle="Rekap bulanan estimasi produksi, konsumsi, cakupan batas atas, dan pengurangan emisi karbon."
    >
      {({ auth }) =>
        auth.installation ? (
          <ReportContent />
        ) : (
          <EmptyState
            title="Profil instalasi belum diatur"
            description="Lengkapi profil instalasi di Pengaturan sebelum melihat atau mengekspor laporan bulanan."
            actionHref="/pengaturan"
            actionLabel="Buka Pengaturan"
          />
        )
      }
    </AppShell>
  );
}
