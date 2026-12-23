import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'SolarSmart — Pemantauan dan Prediksi Energi Surya Rumah',
  description:
    'Aplikasi web untuk mencatat konsumsi listrik, mengestimasi produksi panel surya atap rumah, memprediksi radiasi, dan menghitung emisi terhindar.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="id">
      <body className="min-h-screen bg-canvas text-ink">{children}</body>
    </html>
  );
}
