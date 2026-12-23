'use client';

import { useCallback, useEffect, useState } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type { GreenMetricsResult } from '@/lib/types';

function GreenContent() {
  const [metrics, setMetrics] = useState<GreenMetricsResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadMetrics = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<GreenMetricsResult>('/api/green/metrics');
      setMetrics(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat metrik Green Computing.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    apiFetch<GreenMetricsResult>('/api/green/metrics')
      .then((data) => {
        if (!active) return;
        setMetrics(data);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat metrik Green Computing.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, []);

  if (loading) {
    return <LoadingState label="Memuat metrik pengukuran Green Computing..." />;
  }

  if (error) {
    return (
      <ErrorState
        title="Gagal memuat metrik Green Computing"
        message={error}
        onRetry={() => void loadMetrics()}
      />
    );
  }

  if (!metrics) {
    return null;
  }

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-solar/30 bg-solar-soft/70 px-4 py-3 text-xs leading-relaxed text-ink">
        <span className="font-semibold text-solar">Prinsip Pengukuran Nyata: </span>
        {metrics.measurementNote}
      </div>

      {/* Metrik Model Prediksi */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          Efisiensi Komputasi Model Prediksi (Tanpa LLM)
        </h2>

        {!metrics.installation ? (
          <EmptyState
            title="Profil instalasi belum diatur"
            description="Lengkapi profil instalasi dan jalankan prediksi untuk melihat waktu latih, waktu prediksi, serta ukuran koefisien model Anda."
            actionHref="/pengaturan"
            actionLabel="Atur Profil Instalasi"
          />
        ) : !metrics.model.hasModel ? (
          <EmptyState
            title="Belum ada model prediksi yang dilatih"
            description="Setelah minimal 180 hari data cuaca NASA POWER tersedia dan prediksi dijalankan, waktu latih (ms), waktu prediksi (ms), dan ukuran koefisien (byte) akan tampil di sini."
            actionHref="/prediksi"
            actionLabel="Buka Halaman Prediksi"
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Waktu Latih Model
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-solar">
                {metrics.model.trainMs} ms
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                {metrics.model.trainRows} baris latih (Ridge normal equation)
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Waktu Prediksi Terakhir
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {metrics.model.lastPredictionMs ?? '-'} ms
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Metode aktif:{' '}
                {metrics.model.method === 'ridge' ? 'Ridge' : 'Baseline'}
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Ukuran Koefisien Model
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
                {metrics.model.coefficientsBytes} byte
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Tersimpan di MySQL JSON ({metrics.model.modelsTrainedCount}x latih)
              </p>
            </article>

            <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
              <p className="text-xs font-medium text-ink-muted">
                Akurasi MAE (Model vs Baseline)
              </p>
              <p className="mt-2 text-lg font-bold tabular-nums text-ink">
                {metrics.model.maeModel?.toFixed(4) ?? '-'} vs{' '}
                {metrics.model.maeBaseline?.toFixed(4) ?? '-'}
              </p>
              <p className="mt-1 text-xs text-ink-muted">
                Dilatih hingga: {metrics.model.trainedUntil ?? '-'}
              </p>
            </article>
          </div>
        )}
      </section>

      {/* Metrik Sustainable AI (Groq) */}
      <section className="space-y-3">
        <h2 className="text-base font-semibold text-ink">
          Efisiensi Penggunaan AI Generatif (Groq)
        </h2>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <p className="text-xs font-medium text-ink-muted">
              Total Permintaan Groq
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
              {metrics.ai.totalRequests}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Hari ini: {metrics.ai.today.requestCount} /{' '}
              {metrics.ai.today.dailyLimit} kuota
            </p>
          </article>

          <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <p className="text-xs font-medium text-ink-muted">
              Total Cache Hit AI
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-solar">
              {metrics.ai.totalCacheHits}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Rasio cache hit: {metrics.ai.cacheHitRatePercent.toFixed(1)}%
            </p>
          </article>

          <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <p className="text-xs font-medium text-ink-muted">
              Total Token Terpakai
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
              {metrics.ai.totalTokens}
            </p>
            <p className="mt-1 text-xs text-ink-muted">
              Token hari ini: {metrics.ai.today.totalTokens}
            </p>
          </article>

          <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
            <p className="text-xs font-medium text-ink-muted">
              Entri Cache &amp; Data Tersimpan
            </p>
            <p className="mt-2 text-2xl font-bold tabular-nums text-ink">
              {metrics.ai.cacheEntriesCount} cache
            </p>
            <p className="mt-1 text-xs tabular-nums text-ink-muted">
              {metrics.dataEfficiency.weatherDaysStored} hari cuaca,{' '}
              {metrics.dataEfficiency.consumptionRowsStored} baris konsumsi
            </p>
          </article>
        </div>
      </section>

      {/* Praktik Arsitektur + Catatan Lighthouse */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold text-ink">
          Praktik Green Computing yang Diterapkan
        </h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {metrics.practices.map((practice) => (
            <div
              key={practice.title}
              className="rounded-xl border border-border bg-surface-muted/60 p-4"
            >
              <h3 className="text-sm font-semibold text-ink">
                {practice.title}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-ink-muted">
                {practice.detail}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-4 text-xs text-ink-muted">
          Pengukuran skor Lighthouse dan ukuran transfer halaman dashboard pada build
          produksi dicatat secara manual di berkas <code className="font-mono">README.md</code>.
        </p>
      </section>
    </div>
  );
}

export default function GreenPage() {
  return (
    <AppShell
      title="Green Computing & Sustainable AI"
      subtitle="Transparansi metrik komputasi nyata: waktu latih model, ukuran koefisien, cache hit, dan pemakaian token AI."
    >
      {() => <GreenContent />}
    </AppShell>
  );
}
