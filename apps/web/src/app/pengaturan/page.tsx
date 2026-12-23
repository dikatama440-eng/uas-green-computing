'use client';

import { useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type { Installation } from '@/lib/types';

const CITY_PRESETS = [
  { label: 'Jakarta', lat: -6.2088, lon: 106.8456 },
  { label: 'Bandung', lat: -6.9175, lon: 107.6191 },
  { label: 'Surabaya', lat: -7.2575, lon: 112.7521 },
  { label: 'Yogyakarta', lat: -7.7956, lon: 110.3695 },
  { label: 'Medan', lat: 3.5952, lon: 98.6722 },
];

function InstallationForm({
  initial,
  onSaved,
  initialNotice,
}: {
  initial: Installation | null;
  onSaved: (notice: string) => Promise<void>;
  initialNotice: string | null;
}) {
  const [name, setName] = useState(initial?.name ?? '');
  const [latitude, setLatitude] = useState(
    initial ? String(initial.latitude) : '',
  );
  const [longitude, setLongitude] = useState(
    initial ? String(initial.longitude) : '',
  );
  const [capacityKwp, setCapacityKwp] = useState(
    initial ? String(initial.capacityKwp) : '',
  );
  const [performanceRatio, setPerformanceRatio] = useState(
    initial ? String(initial.performanceRatio) : '0.75',
  );
  const [emissionFactor, setEmissionFactor] = useState(
    initial ? String(initial.emissionFactor) : '0.87',
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(initialNotice);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setSuccessMsg(null);

    const latNum = Number(latitude);
    const lonNum = Number(longitude);
    const kwpNum = Number(capacityKwp);
    const prNum = Number(performanceRatio);
    const efNum = Number(emissionFactor);

    if (name.trim().length < 2) {
      setError('Nama instalasi minimal 2 karakter.');
      return;
    }
    if (!Number.isFinite(latNum) || latNum < -90 || latNum > 90) {
      setError('Latitude harus berada di antara -90 dan 90.');
      return;
    }
    if (!Number.isFinite(lonNum) || lonNum < -180 || lonNum > 180) {
      setError('Longitude harus berada di antara -180 dan 180.');
      return;
    }
    if (!Number.isFinite(kwpNum) || kwpNum < 0.1 || kwpNum > 100) {
      setError('Kapasitas kWp harus berada di antara 0,1 dan 100.');
      return;
    }
    if (!Number.isFinite(prNum) || prNum < 0.1 || prNum > 1) {
      setError('Performance ratio harus berada di antara 0,1 dan 1,0.');
      return;
    }
    if (!Number.isFinite(efNum) || efNum < 0.01 || efNum > 5) {
      setError('Faktor emisi harus berada di antara 0,01 dan 5,0 kgCO2/kWh.');
      return;
    }

    setSaving(true);
    try {
      const result = await apiFetch<{
        installation: Installation;
        locationChanged: boolean;
      }>('/api/installation', {
        method: 'PUT',
        body: JSON.stringify({
          name: name.trim(),
          latitude: latNum,
          longitude: lonNum,
          capacityKwp: kwpNum,
          performanceRatio: prNum,
          emissionFactor: efNum,
        }),
      });
      const notice = result.locationChanged
        ? 'Profil instalasi disimpan. Karena lokasi berubah, data cuaca, model, dan prediksi lama telah dibersihkan—silakan sinkronisasi cuaca ulang di menu Data & Cuaca.'
        : 'Profil instalasi berhasil disimpan.';
      setSuccessMsg(notice);
      await onSaved(notice);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal menyimpan profil instalasi.',
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-5">
      {!initial ? (
        <EmptyState
          title="Profil instalasi belum diatur"
          description="Lengkapi informasi lokasi dan kapasitas panel surya atap rumah Anda di bawah ini agar SolarSmart dapat mengambil data radiasi NASA POWER dan menghitung estimasi produksi."
        />
      ) : null}

      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold text-ink">
          Konfigurasi Panel Surya Rumah
        </h2>
        <p className="mt-1 text-xs text-ink-muted">
          Jika koordinat lokasi diubah, data cuaca NASA POWER, model prediksi, dan
          hasil prediksi lama akan otomatis dihapus untuk menjaga akurasi lokasi baru.
        </p>

        <div className="mt-4">
          <p className="text-xs font-medium text-ink-muted">
            Bantuan isi koordinat kota (opsional):
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {CITY_PRESETS.map((city) => (
              <button
                key={city.label}
                type="button"
                onClick={() => {
                  setLatitude(String(city.lat));
                  setLongitude(String(city.lon));
                  if (!name.trim()) {
                    setName(`Atap Surya ${city.label}`);
                  }
                }}
                className="rounded-lg border border-border bg-surface-muted px-3 py-1.5 text-xs font-medium text-ink transition hover:bg-border/50"
              >
                {city.label}
              </button>
            ))}
          </div>
        </div>

        {error ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-danger/30 bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger"
          >
            {error}
          </div>
        ) : null}

        {successMsg ? (
          <div
            role="status"
            className="mt-4 rounded-lg border border-solar/30 bg-solar-soft px-3.5 py-2.5 text-sm text-solar"
          >
            {successMsg}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="mt-5 grid gap-4 sm:grid-cols-2" noValidate>
          <div className="sm:col-span-2">
            <label
              htmlFor="inst-name"
              className="block text-sm font-medium text-ink"
            >
              Nama Instalasi
            </label>
            <input
              id="inst-name"
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Contoh: Panel Atap Rumah Utama"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
          </div>

          <div>
            <label
              htmlFor="inst-lat"
              className="block text-sm font-medium text-ink"
            >
              Latitude (-90 s.d. 90)
            </label>
            <input
              id="inst-lat"
              type="number"
              step="any"
              required
              value={latitude}
              onChange={(e) => setLatitude(e.target.value)}
              placeholder="-6.2088"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
          </div>

          <div>
            <label
              htmlFor="inst-lon"
              className="block text-sm font-medium text-ink"
            >
              Longitude (-180 s.d. 180)
            </label>
            <input
              id="inst-lon"
              type="number"
              step="any"
              required
              value={longitude}
              onChange={(e) => setLongitude(e.target.value)}
              placeholder="106.8456"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
          </div>

          <div>
            <label
              htmlFor="inst-kwp"
              className="block text-sm font-medium text-ink"
            >
              Kapasitas Panel (kWp, 0,1 - 100)
            </label>
            <input
              id="inst-kwp"
              type="number"
              step="0.01"
              min="0.1"
              max="100"
              required
              value={capacityKwp}
              onChange={(e) => setCapacityKwp(e.target.value)}
              placeholder="2.0"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
          </div>

          <div>
            <label
              htmlFor="inst-pr"
              className="block text-sm font-medium text-ink"
            >
              Performance Ratio (default 0,75)
            </label>
            <input
              id="inst-pr"
              type="number"
              step="0.01"
              min="0.1"
              max="1"
              required
              value={performanceRatio}
              onChange={(e) => setPerformanceRatio(e.target.value)}
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
          </div>

          <div className="sm:col-span-2">
            <label
              htmlFor="inst-ef"
              className="block text-sm font-medium text-ink"
            >
              Faktor Emisi Grid (kgCO2/kWh, default 0,87)
            </label>
            <input
              id="inst-ef"
              type="number"
              step="0.001"
              min="0.01"
              max="5"
              required
              value={emissionFactor}
              onChange={(e) => setEmissionFactor(e.target.value)}
              aria-describedby="ef-help"
              className="mt-1.5 block min-h-11 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm tabular-nums text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
            <p id="ef-help" className="mt-1.5 text-xs text-ink-muted">
              Nilai default 0,87 kgCO2/kWh mengacu pada combined margin ex-post grid
              Jawa-Madura-Bali tahun 2019 (ESDM). Anda dapat menyesuaikannya untuk grid
              wilayah lain atau rilis terbaru.
            </p>
          </div>

          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={saving}
              className="inline-flex min-h-11 items-center justify-center rounded-lg bg-solar px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-solar-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? 'Menyimpan...' : 'Simpan Profil Instalasi'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}

export default function PengaturanPage() {
  const [savedNotice, setSavedNotice] = useState<string | null>(null);

  return (
    <AppShell
      title="Pengaturan Profil Instalasi"
      subtitle="Atur lokasi, kapasitas panel surya, performance ratio, dan faktor emisi jaringan listrik."
    >
      {({ auth, refreshAuth }) => (
        <InstallationForm
          key={auth.installation ? `${auth.installation.id}-${auth.installation.updatedAt}` : 'empty'}
          initial={auth.installation}
          initialNotice={savedNotice}
          onSaved={async (notice) => {
            setSavedNotice(notice);
            await refreshAuth();
          }}
        />
      )}
    </AppShell>
  );
}
