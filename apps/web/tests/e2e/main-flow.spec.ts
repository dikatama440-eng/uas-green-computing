import fs from 'node:fs';
import { expect, test } from '@playwright/test';

function shiftIsoDate(isoDate: string, deltaDays: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2026, (m ?? 1) - 1, d ?? 1));
  dt.setUTCDate(dt.getUTCDate() + deltaDays);
  return dt.toISOString().slice(0, 10);
}

test('alur utama dari daftar, profil, sinkron cuaca, konsumsi, dashboard, prediksi, asisten, laporan, hingga green page', async ({
  page,
}) => {
  const uniqueEmail = `e2e.${Date.now()}@solarsmart-e2e.local`;
  const password = 'PasswordE2E2026!';

  // 1. Register pengguna baru
  await page.goto('/register');
  await page.getByLabel('Nama Lengkap').fill('Pengguna E2E SolarSmart');
  await page.getByLabel('Alamat Email').fill(uniqueEmail);
  await page.getByLabel('Kata Sandi', { exact: true }).fill(password);
  await page.getByLabel('Konfirmasi Kata Sandi').fill(password);
  await page.getByRole('button', { name: 'Daftar' }).click();

  await expect(page).toHaveURL(/\/pengaturan$/, { timeout: 15_000 });
  await expect(
    page.getByRole('heading', { name: 'Pengaturan Profil Instalasi' }),
  ).toBeVisible();

  // 2. Isi profil instalasi (Jakarta preset)
  await page.getByRole('button', { name: 'Jakarta' }).click();
  await page.getByLabel('Kapasitas Panel (kWp, 0,1 - 100)').fill('2.5');
  await page.getByRole('button', { name: 'Simpan Profil Instalasi' }).click();
  await expect(
    page.getByText('Profil instalasi berhasil disimpan.'),
  ).toBeVisible();

  // 3. Buka halaman Data & Cuaca, sinkron NASA POWER nyata, tambah konsumsi & impor CSV
  await page.getByRole('link', { name: 'Data & Cuaca', exact: true }).click();
  await expect(page).toHaveURL(/\/data$/);

  await page.getByRole('button', { name: 'Sinkronkan Cuaca' }).click();
  await expect(page.getByText(/Sinkronisasi berhasil:/)).toBeVisible({
    timeout: 30_000,
  });

  // Ambil tanggal cuaca terakhir yang tampil di kartu ringkasan
  const latestWeatherCell = page
    .locator('section')
    .filter({ hasText: 'Data Cuaca Harian (NASA POWER)' })
    .locator('p.text-lg.font-bold')
    .nth(2);
  const latestWeatherDate = (await latestWeatherCell.textContent())?.trim() ?? '';
  expect(latestWeatherDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

  const dayMinus1 = shiftIsoDate(latestWeatherDate, -1);
  const dayMinus2 = shiftIsoDate(latestWeatherDate, -2);

  // Input konsumsi manual
  await page.getByLabel('Tanggal').fill(latestWeatherDate);
  await page.getByLabel('Konsumsi Listrik (kWh)').fill('10.5');
  await page.getByRole('button', { name: 'Tambah Catatan' }).click();
  await expect(
    page.getByText('Data konsumsi berhasil ditambahkan.'),
  ).toBeVisible();

  // Impor CSV campuran (2 valid, 1 invalid)
  const csvContent = [
    'date,kwh',
    `${dayMinus1},11.2`,
    `${dayMinus2},9.8`,
    '2099-12-31,8.0',
  ].join('\n');

  await page.getByLabel('Pilih File CSV').setInputFiles({
    name: 'konsumsi-e2e.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csvContent, 'utf8'),
  });

  await expect(
    page.getByText(/Hasil Impor: 2 baris berhasil disimpan, 1 baris gagal/),
  ).toBeVisible();

  // 4. Dashboard: cek kartu, grafik, dan filter 7/30/90 hari
  await page.getByRole('link', { name: 'Dashboard', exact: true }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await expect(
    page.getByText('Estimasi Produksi Surya', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Konsumsi Listrik Tercatat', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Cakupan Surya (Batas Atas)', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Potensi Emisi Terhindar', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Grafik Estimasi Produksi vs Konsumsi Harian'),
  ).toBeVisible();

  await page.getByRole('button', { name: '7 Hari' }).click();
  await expect(
    page.getByRole('button', { name: '7 Hari' }),
  ).toHaveAttribute('aria-pressed', 'true');

  // 5. Prediksi: latih model Ridge & tampilkan target + MAE
  await page.getByRole('link', { name: 'Prediksi', exact: true }).click();
  await expect(page).toHaveURL(/\/prediksi$/);
  await page
    .getByRole('button', { name: 'Hitung Prediksi Hari Berikutnya' })
    .click();
  await expect(page.getByText('Tanggal Target Prediksi')).toBeVisible({
    timeout: 15_000,
  });
  await expect(page.getByText('Perbandingan MAE Uji (20% Akhir)')).toBeVisible();

  // 6. Asisten AI: buat rekomendasi (AI atau fallback aturan)
  await page.getByRole('link', { name: 'Asisten AI', exact: true }).click();
  await expect(page).toHaveURL(/\/asisten$/);
  await page.getByRole('button', { name: 'Buat Rekomendasi' }).click();
  await expect(page.getByText('Rekomendasi 1', { exact: true })).toBeVisible({
    timeout: 20_000,
  });
  await expect(page.getByText('Rekomendasi 3', { exact: true })).toBeVisible();

  // 7. Laporan bulanan & unduh CSV
  await page.getByRole('link', { name: 'Laporan', exact: true }).click();
  await expect(page).toHaveURL(/\/laporan$/);
  const targetMonth = latestWeatherDate.slice(0, 7);
  await page.getByLabel('Pilih Bulan Laporan').fill(targetMonth);
  await expect(
    page.getByRole('heading', {
      name: `Laporan Energi Bulanan — ${targetMonth}`,
    }),
  ).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Unduh CSV' }).click(),
  ]);
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const downloadedCsv = fs.readFileSync(downloadPath!, 'utf8');
  expect(downloadedCsv).toContain('Estimasi Produksi (kWh)');
  expect(downloadedCsv).toContain('TOTAL');

  // 8. Halaman Green Computing & cek responsif 360px
  await page.getByRole('link', { name: 'Green Computing', exact: true }).click();
  await expect(page).toHaveURL(/\/green$/);
  await expect(
    page.getByText('Waktu Latih Model', { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText('Ukuran Koefisien Model', { exact: true }),
  ).toBeVisible();

  await page.setViewportSize({ width: 360, height: 800 });
  const hasOverflow = await page.evaluate(
    () => document.documentElement.scrollWidth > window.innerWidth,
  );
  expect(hasOverflow).toBe(false);

  // 9. Logout dan login kembali
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.getByRole('button', { name: 'Keluar' }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel('Alamat Email').fill(uniqueEmail);
  await page.getByLabel('Kata Sandi').fill(password);
  await page.getByRole('button', { name: 'Masuk' }).click();
  await expect(page).toHaveURL(/\/dashboard$/);
});
