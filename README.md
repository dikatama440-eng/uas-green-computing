# SolarSmart

**Smart Renewable Energy System** — aplikasi web pemantauan, prediksi, dan rekomendasi energi panel surya atap rumah berbasis *Green Computing* dan *Sustainable AI*.

---

## Kejujuran Data dan Batasan Sistem

SolarSmart menampilkan catatan transparansi berikut secara eksplisit di antarmuka pengguna:

1. **Produksi surya adalah estimasi**, dihitung dari kapasitas panel (`kWp`), radiasi matahari harian (`GHI`), dan *performance ratio*, bukan pembacaan sensor IoT atau inverter secara langsung.
2. **Konsumsi listrik diinput manual** per tanggal (atau diimpor melalui file CSV `date,kwh`).
3. **Data cuaca berasal dari NASA POWER** (`ALLSKY_SFC_SW_DWN` dan `T2M`) yang secara alami memiliki jeda keterlambatan beberapa hari dari tanggal berjalan.
4. **Energi terpakai dan cakupan surya adalah batas atas (*upper bound*)**: tanpa data per jam, sistem menghitung `terpakai_kwh = min(produksi, konsumsi)` pada agregasi harian.
5. **Di luar lingkup**: sensor IoT, data *real-time*, simulasi baterai, kontrol perangkat keras, pembayaran, multi-role, dan aplikasi mobile native.

---

## Diagram Arsitektur

```mermaid
flowchart LR
  Browser["Browser Pengguna (Next.js UI)"] -->|"/api/* (Cookie httpOnly Same-Origin)"| NextProxy["Next.js 16 on Vercel (rewrites API_INTERNAL_URL)"]
  NextProxy -->|"HTTP/HTTPS Proxy"| ApiServer["Express 5 API (Node.js 24 LTS)"]
  ApiServer -->|"SQL Parameterized + TLS"| MySQL["MySQL 8 / TiDB Cloud"]
  ApiServer -->|"HTTPS GET (Timeout 20s, Retry 2x)"| NasaPower["NASA POWER Daily Point API"]
  ApiServer -->|"HTTPS Chat Completions (Hanya Agregat)"| GroqApi["Groq API (openai/gpt-oss-20b)"]
```

---

## Tech Stack

- **Runtime**: Node.js 24 LTS (`>=24.0.0`)
- **Frontend**: Next.js 16.5.2 (App Router, TypeScript strict), Tailwind CSS v4, Recharts 3
- **Backend**: Express 5, TypeScript strict, Helmet, `express-rate-limit`, Pino
- **Database**: MySQL 8, Knex 3, `mysql2`
- **Keamanan & Validasi**: Zod v4, `argon2id`, JWT (`HS256`, cookie `httpOnly`, `sameSite=lax`, `secure` di produksi), verifikasi `Origin` terhadap `WEB_ORIGIN`, sanitasi ekspor CSV
- **AI Generatif**: `groq-sdk` (hanya menerima ringkasan angka agregat tanpa PII/koordinat, batas 20 permintaan/pengguna/hari, cache berbasis SHA-256)
- **Pengujian**: Vitest, Supertest, Playwright

---

## Struktur Repositori

```text
.
├── apps/
│   ├── api/
│   │   ├── migrations/        # Skema Knex MySQL (8 tabel)
│   │   ├── src/
│   │   │   ├── config/        # env, logger (Pino redaction), db (TLS support)
│   │   │   ├── controllers/   # Handler HTTP & validasi Zod
│   │   │   ├── db/            # migrate, rollback, seed demo
│   │   │   ├── middleware/    # auth, originCheck, rateLimit, errorHandler
│   │   │   ├── ml/            # Ridge regression (normal equation) TypeScript
│   │   │   ├── repositories/  # Query terparameter per user/instalasi
│   │   │   ├── routes/        # Routing Express 5
│   │   │   ├── services/      # Logika bisnis, NASA POWER, Groq, Green metrics
│   │   │   └── utils/         # Rumus solar, CSV sanitizer, utilitas tanggal
│   │   └── tests/             # Unit & integration tests (Vitest + Supertest)
│   └── web/
│       ├── src/
│       │   ├── app/           # Halaman App Router (/login, /register, /dashboard, /data, /prediksi, /asisten, /laporan, /pengaturan, /green)
│       │   ├── components/    # AppShell, state loading/kosong/error, lazy chart
│       │   └── lib/           # API client & tipe TypeScript
│       └── tests/e2e/         # Pengujian end-to-end Playwright
├── .env.example
├── render.yaml
└── package.json
```

---

## Rumus Perhitungan Energi

Semua rumus dikonsolidasikan di [solarFormulas.ts](apps/api/src/utils/solarFormulas.ts) dan diuji unit test:

- `produksi_kwh = kwp * ghi * pr` (dengan `ghi` dalam `kWh/m2/hari` dari NASA POWER `ALLSKY_SFC_SW_DWN`)
- `terpakai_kwh = min(produksi_kwh, konsumsi_kwh)` per hari
- `cakupan_persen = sum(terpakai_kwh) / sum(konsumsi_kwh) * 100` (jika `sum(konsumsi_kwh) == 0`, hasil `0` tanpa pembagian dengan nol)
- `emisi_terhindar_kg = sum(terpakai_kwh) * faktor_emisi`

Hanya hari yang memiliki data cuaca (`ghi` valid, bukan `-999`) **dan** catatan konsumsi listrik yang diikutsertakan dalam agregasi.

**Referensi Faktor Emisi Default**: `0,87 kgCO2/kWh` mengacu pada *combined margin ex-post* grid Jawa-Madura-Bali tahun 2019 (Kementerian ESDM). Nilai ini dapat diubah oleh pengguna pada halaman Pengaturan sesuai grid wilayah atau rilis data yang lebih baru.

---

## Environment Variables

Salin contoh konfigurasi dari `.env.example`:

### Backend (`apps/api/.env`)

```env
NODE_ENV=development
PORT=4000
DATABASE_URL=mysql://root:@127.0.0.1:3306/solarsmart
DATABASE_SSL=false
# DATABASE_SSL_REJECT_UNAUTHORIZED=true
# DATABASE_SSL_CA=
JWT_SECRET=isi_string_acak_minimal_32_karakter_aman
GROQ_API_KEY=
GROQ_MODEL=openai/gpt-oss-20b
WEB_ORIGIN=http://localhost:3000
TRUST_PROXY=false
```

### Frontend (`apps/web/.env.local`)

```env
API_INTERNAL_URL=http://127.0.0.1:4000
```

> Catatan keamanan: Jangan pernah menaruh `GROQ_API_KEY`, `JWT_SECRET`, atau `DATABASE_URL` di `apps/web` atau variabel berawalan `NEXT_PUBLIC_`.

---

## Cara Menjalankan di Lokal

### 1. Prasyarat

- Node.js 24 LTS (`node -v` >= 24)
- MySQL 8 berjalan di lokal (atau instance MySQL 8 remote)

### 2. Instalasi dan Database

```bash
npm install
mysql -h 127.0.0.1 -u root -e "CREATE DATABASE IF NOT EXISTS solarsmart CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;"
```

Siapkan `apps/api/.env` (dengan `JWT_SECRET` acak minimal 32 karakter) dan `apps/web/.env.local`.

### 3. Migrasi & Seed Demo

```bash
npm run migrate
npm run seed
```

Script `seed` membuat akun demo berlabel **Demo** dengan 365 hari data cuaca, 90 hari data konsumsi, serta model prediksi yang sudah dilatih:
- **Email**: `demo@solarsmart.local`
- **Password**: `DemoSolar2026!` (dapat diubah melalui env `DEMO_USER_PASSWORD` saat menjalankan seed)

### 4. Menjalankan Aplikasi

```bash
# Mode pengembangan (API port 4000 + Web port 3000)
npm run dev
```

Atau jalankan dalam mode build produksi lokal:

```bash
npm run build
npm run start --workspace=apps/api
npm run start --workspace=apps/web
```

### 5. Daftar Script Root

- `npm run dev` — Menjalankan API dan Web secara bersamaan untuk pengembangan
- `npm run build` — Kompilasi TypeScript backend dan build produksi Next.js
- `npm run test` — Menjalankan unit & integration test Vitest + Supertest
- `npm run test:e2e` — Menjalankan E2E Playwright alur utama pada build produksi
- `npm run lint` — Menjalankan ESLint pada `apps/api` dan `apps/web`
- `npm run typecheck` — Pengecekan tipe TypeScript strict
- `npm run migrate` — Menjalankan migrasi Knex ke MySQL
- `npm run seed` — Mengisi akun dan data demo berlabel "Demo"

---

## Hasil Evaluasi Model Prediksi (Data Nyata NASA POWER 3 Tahun)

Model Ridge regression (normal equation, 7 fitur: `ghi_h0`, `ghi_h1`, `ghi_h2`, `ghi_mean7`, `temp_h0`, `sin_doy`, `cos_doy`; split kronologis 80/20 tanpa shuffle; standarisasi memakai statistik data latih saja) diuji langsung terhadap data historis nyata NASA POWER rentang 3 tahun hingga `2026-12-17`:

| Lokasi Uji | Baris Mentah | Baris Valid | Latih / Uji (80/20) | MAE Ridge (kWh/m2) | MAE Baseline 7-Hari (kWh/m2) | Metode Terpilih | Waktu Latih / Prediksi | Ukuran Koefisien |
|---|---|---|---|---|---|---|---|---|
| Jakarta (`-6.2088, 106.8456`) | 1.090 hari | 1.075 baris | 860 / 215 | **0,5102** | 0,6195 | `ridge` | 5 ms / 1 ms | 605 byte |
| Bandung (`-6.9175, 107.6191`) | 1.090 hari | 1.075 baris | 860 / 215 | **0,5034** | 0,6423 | `ridge` | 1 ms / 1 ms | 603 byte |

Jika pada suatu lokasi `MAE model >= MAE baseline`, sistem otomatis memilih `baseline` (rata-rata GHI 7 hari terakhir) dan menampilkan alasannya di halaman `/prediksi`.

---

## Metrik Green Computing & Pengukuran Halaman Dashboard

Pengukuran dilakukan pada build produksi lokal (`next start` + API terkompilasi) menggunakan akun demo (`demo@solarsmart.local`):

- **Skor Lighthouse (`/dashboard`, mode mobile default Lighthouse dengan cookie sesi terautentikasi)**:
  - Performance: **85** (FCP `787 ms`, LCP `787 ms`)
  - Accessibility: **100**
  - Best Practices: **100**
  - SEO: **100**
- **Ukuran Transfer Halaman `/dashboard`**:
  - Audit Lighthouse (`total-byte-weight`): **295.126 byte** (~**288,2 KB**)
  - Cold reload desktop via Chrome DevTools Protocol (cache dinonaktifkan, termasuk pemuatan grafik Recharts dinamis & panggilan API): **366.194 byte** (**357,61 KB**, 34 request)
- **Praktik Efisiensi Arsitektur**:
  1. Model Ridge ditulis murni di TypeScript (~600 byte koefisien JSON), tanpa dependensi runtime ML berat.
  2. Pelatihan ulang hanya dipicu jika terdapat minimal 30 hari data cuaca baru atau koordinat lokasi berubah.
  3. Sinkronisasi cuaca NASA POWER bersifat inkremental setelah penarikan awal 3 tahun.
  4. Agregasi 7/30/90 hari dihitung langsung di SQL (`SUM`, `LEAST`) dan tabel konsumsi memakai paginasi.
  5. Tanpa *polling* latar belakang; komponen grafik Recharts dimuat secara malas (*lazy-loaded*) dengan `next/dynamic`.
  6. Rekomendasi Groq di-cache berdasarkan hash SHA-256 ringkasan data, model, dan versi prompt; kuota dibatasi 20 permintaan/pengguna/hari; tanpa klaim angka emisi komputasi karena daya perangkat keras tidak diukur.

---

## Panduan Deploy Produksi (Vercel + API Node + MySQL Terkelola)

### Pemilihan Layanan dan Catatan Paket Gratis

Berdasarkan kondisi paket layanan cloud:
- **Web (Next.js)**: **Vercel** (Hobby gratis untuk proyek pribadi/akademik, mendukung rewrite `/api/*` ke backend API agar cookie tetap satu origin).
- **Backend API (Express 5 / Node 24)**:
  - **Render Web Service (Free Tier)**: gratis tanpa kartu kredit untuk 1 layanan Node; otomatis *spin down* setelah 15 menit tidak aktif (*cold start* sekitar 30-50 detik pada request pertama). Manifest `render.yaml` sudah tersedia di root repo.
  - **Railway**: menyediakan kredit uji coba/gratis terbatas ($5/bulan kredit; layanan tidur saat idle atau berbayar paket Hobby $5/bulan jika aktif penuh). Tersedia `apps/api/Dockerfile` jika memilih Railway/container.
- **Database MySQL Terkelola**:
  - **Aiven** dan **Render** tidak lagi menyediakan tier gratis untuk MySQL (berbayar mulai sekitar $5-$7/bulan).
  - **TiDB Cloud Starter** menyediakan tier gratis permanen tanpa kartu kredit dengan kapasitas **5 GiB** penyimpanan transaksional dan kompatibel protokol MySQL (`mysql2` + TLS), tanpa menggunakan stored procedure/trigger (aplikasi SolarSmart tidak memakai trigger atau stored procedure).

### Langkah Deploy

1. **Siapkan Database MySQL Cloud (misal TiDB Cloud Starter)**:
   - Buat cluster baru, catat string koneksi `mysql://USER:PASSWORD@HOST:4000/solarsmart` dan unduh/aktifkan sertifikat CA jika diminta.
2. **Deploy API (`apps/api`) ke Render atau Railway**:
   - Jika memakai Render, impor repo dan gunakan `render.yaml` (atau set Root Directory kosong dengan Build Command `npm ci && npm run build --workspace=apps/api` dan Start Command `npm run migrate:prod --workspace=apps/api && npm run start --workspace=apps/api`).
   - Isi environment variables di dashboard API:
     - `NODE_ENV=production`
     - `DATABASE_URL=<connection_string_mysql_cloud>`
     - `DATABASE_SSL=true`
     - `DATABASE_SSL_REJECT_UNAUTHORIZED=true`
     - `JWT_SECRET=<string_acak_minimal_32_karakter>`
     - `GROQ_API_KEY=<kunci_api_groq>`
     - `GROQ_MODEL=openai/gpt-oss-20b`
     - `WEB_ORIGIN=https://<domain-vercel-anda>.vercel.app` (tanpa trailing slash)
     - `TRUST_PROXY=1`
   - Verifikasi `GET https://<domain-api-anda>/api/health` mengembalikan `{"data":{"status":"ok","database":"connected",...}}`.
   - Opsional: jalankan `npm run seed:prod --workspace=apps/api` sekali untuk mengisi akun demo.
3. **Deploy Web (`apps/web`) ke Vercel**:
   - Impor repo di Vercel dan set **Root Directory** ke `apps/web`.
   - Pastikan **Framework Preset** adalah `Next.js` (otomatis terbaca dari `apps/web/vercel.json`).
   - Tambahkan Environment Variable di Vercel (Production & Preview):
     - `API_INTERNAL_URL=https://<domain-api-anda>` (tanpa `/api` di akhir dan tanpa trailing slash)
   - Deploy. Karena `next.config.ts` mengevaluasi `API_INTERNAL_URL` saat build untuk `rewrites`, lakukan redeploy apabila `API_INTERNAL_URL` diubah.

---

## Skenario Demo 5 Menit

1. **Menit 0:00 - 1:00 (Masuk & Transparansi Data)**: Buka `/login`, masuk dengan akun `demo@solarsmart.local` / `DemoSolar2026!` (atau daftar akun baru di `/register` dan atur lokasi di `/pengaturan`). Tunjukkan badge `Demo` dan banner transparansi data bahwa produksi adalah estimasi serta data cuaca memiliki jeda beberapa hari.
2. **Menit 1:00 - 2:00 (Data Cuaca & Konsumsi)**: Buka `/data`, perlihatkan riwayat cuaca NASA POWER dan contoh input manual atau impor CSV (`date,kwh`) serta validasi error tanggal masa depan.
3. **Menit 2:00 - 3:00 (Dashboard & Rumus)**: Buka `/dashboard`, ganti filter `7 Hari`, `30 Hari`, dan `90 Hari`, jelaskan 4 metrik utama, grafik produksi vs konsumsi, serta catatan batas atas dan faktor emisi `0,87 kgCO2/kWh` (ESDM 2019).
4. **Menit 3:00 - 4:00 (Prediksi & Asisten AI)**: Buka `/prediksi`, klik `Hitung Prediksi Hari Berikutnya`, tunjukkan perbandingan MAE Ridge vs MAE Baseline. Lanjut ke `/asisten`, klik `Buat Rekomendasi` dan ajukan satu pertanyaan energi serta satu pertanyaan di luar topik energi di chatbot.
5. **Menit 4:00 - 5:00 (Laporan & Green Computing)**: Buka `/laporan`, unduh CSV aman (tunjukkan sanitasi formula) dan tampilan cetak (`Cetak Laporan`). Akhiri di `/green` untuk menunjukkan metrik nyata waktu latih/prediksi (ms), ukuran koefisien (byte), jumlah request & cache hit Groq, serta total token.
