'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type {
  Consumption,
  ConsumptionListResponse,
  CsvImportResult,
  Installation,
  WeatherOverview,
  WeatherSyncResult,
} from '@/lib/types';

function getTodayJakartaDate(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Jakarta',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function DataWorkspace({ installation }: { installation: Installation }) {
  const [weather, setWeather] = useState<WeatherOverview | null>(null);
  const [consumptions, setConsumptions] = useState<ConsumptionListResponse | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  // Sync cuaca state
  const [syncing, setSyncing] = useState(false);
  const [syncNotice, setSyncNotice] = useState<{
    kind: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);

  // Form tambah/edit konsumsi
  const [dateInput, setDateInput] = useState(getTodayJakartaDate());
  const [kwhInput, setKwhInput] = useState('');
  const [editingId, setEditingId] = useState<number | null>(null);
  const [savingRow, setSavingRow] = useState(false);
  const [formMsg, setFormMsg] = useState<{
    kind: 'success' | 'error';
    text: string;
  } | null>(null);

  // CSV Import state
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState<string | null>(null);
  const [importResult, setImportResult] = useState<CsvImportResult | null>(null);

  const fetchAll = useCallback(async (targetPage: number) => {
    setLoading(true);
    setLoadError(null);
    try {
      const [wData, cData] = await Promise.all([
        apiFetch<WeatherOverview>('/api/weather'),
        apiFetch<ConsumptionListResponse>(
          `/api/consumptions?page=${targetPage}&limit=15`,
        ),
      ]);
      setWeather(wData);
      setConsumptions(cData);
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Gagal memuat data cuaca dan konsumsi.',
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<WeatherOverview>('/api/weather'),
      apiFetch<ConsumptionListResponse>(`/api/consumptions?page=${page}&limit=15`),
    ])
      .then(([wData, cData]) => {
        if (!active) return;
        setWeather(wData);
        setConsumptions(cData);
        setLoadError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setLoadError(
          err instanceof Error
            ? err.message
            : 'Gagal memuat data cuaca dan konsumsi.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [page]);

  async function handleSyncWeather() {
    setSyncing(true);
    setSyncNotice(null);
    try {
      const res = await apiFetch<WeatherSyncResult>('/api/weather/sync', {
        method: 'POST',
      });
      setWeather({
        installation,
        summary: res.summary,
        recent: res.recent,
      });

      if (res.fromCache) {
        setSyncNotice({
          kind: 'warning',
          text:
            res.warning ??
            'NASA POWER gagal dijangkau. Menampilkan data cache tersimpan.',
        });
      } else if (res.alreadyUpToDate) {
        setSyncNotice({
          kind: 'success',
          text: 'Data cuaca sudah paling mutakhir sampai tanggal terbaru yang tersedia.',
        });
      } else {
        setSyncNotice({
          kind: 'success',
          text: `Sinkronisasi berhasil: ${res.savedCount} hari data cuaca baru disimpan (total ${res.summary.totalDays} hari).`,
        });
      }
    } catch (err) {
      setSyncNotice({
        kind: 'error',
        text:
          err instanceof Error
            ? err.message
            : 'Gagal menyinkronkan data cuaca NASA POWER.',
      });
    } finally {
      setSyncing(false);
    }
  }

  async function handleSaveConsumption(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormMsg(null);

    const kwhVal = Number(kwhInput);
    if (!dateInput) {
      setFormMsg({ kind: 'error', text: 'Tanggal wajib dipilih.' });
      return;
    }
    if (!Number.isFinite(kwhVal) || kwhVal < 0) {
      setFormMsg({ kind: 'error', text: 'Nilai kWh harus berupa angka >= 0.' });
      return;
    }

    setSavingRow(true);
    try {
      if (editingId !== null) {
        await apiFetch<{ item: Consumption }>(`/api/consumptions/${editingId}`, {
          method: 'PUT',
          body: JSON.stringify({ date: dateInput, kwh: kwhVal }),
        });
        setFormMsg({ kind: 'success', text: 'Data konsumsi berhasil diperbarui.' });
        setEditingId(null);
      } else {
        await apiFetch<{ item: Consumption }>('/api/consumptions', {
          method: 'POST',
          body: JSON.stringify({ date: dateInput, kwh: kwhVal }),
        });
        setFormMsg({ kind: 'success', text: 'Data konsumsi berhasil ditambahkan.' });
      }
      setKwhInput('');
      await fetchAll(page);
    } catch (err) {
      setFormMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal menyimpan data konsumsi.',
      });
    } finally {
      setSavingRow(false);
    }
  }

  async function handleDelete(id: number, dateStr: string) {
    setFormMsg(null);
    try {
      await apiFetch<{ deleted: boolean }>(`/api/consumptions/${id}`, {
        method: 'DELETE',
      });
      if (editingId === id) {
        setEditingId(null);
        setKwhInput('');
      }
      setFormMsg({
        kind: 'success',
        text: `Catatan konsumsi tanggal ${dateStr} berhasil dihapus.`,
      });
      await fetchAll(page);
    } catch (err) {
      setFormMsg({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Gagal menghapus data konsumsi.',
      });
    }
  }

  async function handleCsvFile(file: File | undefined) {
    if (!file) return;
    setImportError(null);
    setImportResult(null);

    if (file.size > 1_048_576) {
      setImportError('Ukuran file CSV melebihi batas maksimal 1 MB.');
      return;
    }

    setImporting(true);
    try {
      const text = await file.text();
      const result = await apiFetch<CsvImportResult>('/api/consumptions/import', {
        method: 'POST',
        body: JSON.stringify({ csv: text }),
      });
      setImportResult(result);
      await fetchAll(1);
      setPage(1);
    } catch (err) {
      setImportError(
        err instanceof Error ? err.message : 'Gagal mengimpor file CSV.',
      );
    } finally {
      setImporting(false);
    }
  }

  if (loading) {
    return <LoadingState label="Memuat data cuaca dan catatan konsumsi..." />;
  }

  if (loadError) {
    return (
      <ErrorState
        title="Gagal memuat halaman data"
        message={loadError}
        onRetry={() => fetchAll(page)}
      />
    );
  }

  const today = getTodayJakartaDate();

  return (
    <div className="space-y-6">
      {/* Bagian 1: Sinkronisasi Cuaca NASA POWER */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Data Cuaca Harian (NASA POWER)
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Lokasi: {installation.name} ({installation.latitude},{' '}
              {installation.longitude}). Sinkron pertama mengambil data 3 tahun;
              sinkron berikutnya hanya mengambil tanggal baru.
            </p>
          </div>
          <button
            type="button"
            onClick={handleSyncWeather}
            disabled={syncing}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-solar px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-solar-hover disabled:opacity-60"
          >
            {syncing ? 'Menyinkronkan...' : 'Sinkronkan Cuaca'}
          </button>
        </div>

        {syncNotice ? (
          <div
            role={syncNotice.kind === 'error' ? 'alert' : 'status'}
            className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${
              syncNotice.kind === 'error'
                ? 'border-danger/30 bg-danger-soft/60 text-danger'
                : syncNotice.kind === 'warning'
                  ? 'border-amber/40 bg-amber-soft/70 text-ink'
                  : 'border-solar/30 bg-solar-soft text-solar'
            }`}
          >
            {syncNotice.text}
          </div>
        ) : null}

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <div className="rounded-xl bg-surface-muted p-3.5">
            <p className="text-xs text-ink-muted">Total Hari Tersimpan</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">
              {weather?.summary.totalDays ?? 0} hari
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted p-3.5">
            <p className="text-xs text-ink-muted">Tanggal Paling Awal</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">
              {weather?.summary.earliestDate ?? '-'}
            </p>
          </div>
          <div className="rounded-xl bg-surface-muted p-3.5">
            <p className="text-xs text-ink-muted">Tanggal Terakhir</p>
            <p className="mt-1 text-lg font-bold tabular-nums text-ink">
              {weather?.summary.latestDate ?? '-'}
            </p>
          </div>
        </div>

        {weather && weather.recent.length > 0 ? (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-border text-ink-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">Tanggal</th>
                  <th className="py-2 pr-4 font-medium">GHI (kWh/m2/hari)</th>
                  <th className="py-2 font-medium">Suhu Rata-rata (C)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {weather.recent.slice(0, 7).map((row) => (
                  <tr key={row.id}>
                    <td className="py-2 pr-4 tabular-nums">{row.date}</td>
                    <td className="py-2 pr-4 tabular-nums">
                      {row.ghi !== null ? row.ghi.toFixed(2) : 'Kosong'}
                    </td>
                    <td className="py-2 tabular-nums">
                      {row.tempC !== null ? row.tempC.toFixed(1) : 'Kosong'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="mt-4 text-xs text-ink-muted">
            Belum ada data cuaca tersimpan. Klik tombol Sinkronkan Cuaca di atas untuk
            mengunduh data historis 3 tahun dari NASA POWER.
          </p>
        )}
      </section>

      {/* Bagian 2: Input Manual & Impor CSV */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold text-ink">
            {editingId !== null ? 'Ubah Catatan Konsumsi' : 'Catat Konsumsi Harian'}
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Satu catatan per tanggal, maksimal tanggal hari ini ({today}).
          </p>

          {formMsg ? (
            <div
              role={formMsg.kind === 'error' ? 'alert' : 'status'}
              className={`mt-4 rounded-lg border px-3.5 py-2.5 text-sm ${
                formMsg.kind === 'error'
                  ? 'border-danger/30 bg-danger-soft/60 text-danger'
                  : 'border-solar/30 bg-solar-soft text-solar'
              }`}
            >
              {formMsg.text}
            </div>
          ) : null}

          <form onSubmit={handleSaveConsumption} className="mt-4 space-y-4" noValidate>
            <div>
              <label
                htmlFor="cons-date"
                className="block text-sm font-medium text-ink"
              >
                Tanggal
              </label>
              <input
                id="cons-date"
                type="date"
                max={today}
                required
                value={dateInput}
                onChange={(e) => setDateInput(e.target.value)}
                className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
              />
            </div>

            <div>
              <label
                htmlFor="cons-kwh"
                className="block text-sm font-medium text-ink"
              >
                Konsumsi Listrik (kWh)
              </label>
              <input
                id="cons-kwh"
                type="number"
                step="0.01"
                min="0"
                max="10000"
                required
                value={kwhInput}
                onChange={(e) => setKwhInput(e.target.value)}
                placeholder="Contoh: 12.5"
                className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
              />
            </div>

            <div className="flex flex-wrap gap-2">
              <button
                type="submit"
                disabled={savingRow}
                className="inline-flex min-h-11 items-center justify-center rounded-lg bg-solar px-4 py-2 text-sm font-semibold text-white transition hover:bg-solar-hover disabled:opacity-60"
              >
                {savingRow
                  ? 'Menyimpan...'
                  : editingId !== null
                    ? 'Perbarui Catatan'
                    : 'Tambah Catatan'}
              </button>
              {editingId !== null ? (
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(null);
                    setDateInput(today);
                    setKwhInput('');
                    setFormMsg(null);
                  }}
                  className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-4 py-2 text-sm font-medium text-ink hover:bg-surface-muted"
                >
                  Batal Ubah
                </button>
              ) : null}
            </div>
          </form>
        </section>

        <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
          <h2 className="text-base font-semibold text-ink">
            Impor Data CSV Konsumsi
          </h2>
          <p className="mt-1 text-xs text-ink-muted">
            Format wajib: header <code className="font-mono">date,kwh</code>, ukuran
            maksimal 1 MB. Baris gagal atau tanggal duplikat akan dilaporkan.
          </p>

          <pre className="mt-3 overflow-x-auto rounded-lg bg-surface-muted p-3 font-mono text-xs text-ink">
            {`date,kwh\n2026-12-01,11.8\n2026-12-02,13.2`}
          </pre>

          <div className="mt-4">
            <label
              htmlFor="csv-upload"
              className="block text-sm font-medium text-ink"
            >
              Pilih File CSV
            </label>
            <input
              id="csv-upload"
              type="file"
              accept=".csv,text/csv"
              disabled={importing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                void handleCsvFile(f);
                e.target.value = '';
              }}
              className="mt-1.5 block w-full text-sm text-ink file:mr-3 file:min-h-10 file:rounded-lg file:border file:border-border file:bg-surface-muted file:px-3.5 file:py-2 file:text-xs file:font-semibold file:text-ink hover:file:bg-border/40"
            />
          </div>

          {importing ? (
            <p className="mt-3 text-xs font-medium text-ink-muted">
              Mengunggah dan memvalidasi CSV...
            </p>
          ) : null}

          {importError ? (
            <div
              role="alert"
              className="mt-4 rounded-lg border border-danger/30 bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger"
            >
              {importError}
            </div>
          ) : null}

          {importResult ? (
            <div className="mt-4 space-y-2 rounded-xl border border-border bg-surface-muted p-3.5 text-xs">
              <p className="font-semibold text-ink">
                Hasil Impor: {importResult.importedCount} baris berhasil disimpan,{' '}
                {importResult.failedCount} baris gagal (dari {importResult.totalRows}{' '}
                baris data).
              </p>
              {importResult.failedRows.length > 0 ? (
                <div className="max-h-40 overflow-y-auto rounded-lg border border-border bg-surface p-2">
                  <ul className="space-y-1 text-danger">
                    {importResult.failedRows.map((item) => (
                      <li key={`${item.row}-${item.raw}`}>
                        Baris {item.row} ({item.raw}): {item.reason}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
          ) : null}
        </section>
      </div>

      {/* Bagian 3: Riwayat Konsumsi (Paginasi) */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-ink">
            Riwayat Konsumsi Listrik ({consumptions?.pagination.total ?? 0} catatan)
          </h2>
          {consumptions && consumptions.pagination.totalPages > 1 ? (
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="min-h-9 rounded-lg border border-border px-3 font-medium text-ink disabled:opacity-40"
              >
                Sebelumnya
              </button>
              <span className="tabular-nums text-ink-muted">
                Halaman {consumptions.pagination.page} dari{' '}
                {consumptions.pagination.totalPages}
              </span>
              <button
                type="button"
                disabled={page >= consumptions.pagination.totalPages}
                onClick={() =>
                  setPage((p) =>
                    Math.min(consumptions.pagination.totalPages, p + 1),
                  )
                }
                className="min-h-9 rounded-lg border border-border px-3 font-medium text-ink disabled:opacity-40"
              >
                Berikutnya
              </button>
            </div>
          ) : null}
        </div>

        {!consumptions || consumptions.items.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title="Belum ada catatan konsumsi listrik"
              description="Tambahkan konsumsi listrik harian melalui formulir di atas atau impor file CSV berformat date,kwh."
            />
          </div>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs text-ink-muted">
                <tr>
                  <th className="py-2 pr-4 font-medium">Tanggal</th>
                  <th className="py-2 pr-4 font-medium">Konsumsi (kWh)</th>
                  <th className="py-2 text-right font-medium">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/60">
                {consumptions.items.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2.5 pr-4 tabular-nums">{item.date}</td>
                    <td className="py-2.5 pr-4 font-medium tabular-nums">
                      {item.kwh.toFixed(2)} kWh
                    </td>
                    <td className="py-2.5 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingId(item.id);
                            setDateInput(item.date);
                            setKwhInput(String(item.kwh));
                            setFormMsg(null);
                          }}
                          className="rounded-md border border-border px-2.5 py-1 text-xs font-medium text-ink hover:bg-surface-muted"
                        >
                          Ubah
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item.id, item.date)}
                          className="rounded-md border border-danger/30 px-2.5 py-1 text-xs font-medium text-danger hover:bg-danger-soft"
                        >
                          Hapus
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

export default function DataPage() {
  return (
    <AppShell
      title="Data Cuaca & Konsumsi Listrik"
      subtitle="Sinkronisasi data radiasi NASA POWER serta kelola catatan konsumsi harian Anda."
    >
      {({ auth }) =>
        auth.installation ? (
          <DataWorkspace installation={auth.installation} />
        ) : (
          <EmptyState
            title="Profil instalasi belum dikonfigurasi"
            description="Lengkapi lokasi dan kapasitas panel surya di Pengaturan sebelum menyinkronkan data cuaca atau mencatat konsumsi."
            actionHref="/pengaturan"
            actionLabel="Buka Pengaturan"
          />
        )
      }
    </AppShell>
  );
}
