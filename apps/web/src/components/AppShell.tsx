'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiClientError, apiFetch } from '@/lib/api';
import type { AuthMeResponse } from '@/lib/types';
import { DataHonestyBanner, ErrorState, LoadingState } from './States';

const NAV_ITEMS = [
  { href: '/dashboard', label: 'Dashboard' },
  { href: '/data', label: 'Data & Cuaca' },
  { href: '/prediksi', label: 'Prediksi' },
  { href: '/asisten', label: 'Asisten AI' },
  { href: '/laporan', label: 'Laporan' },
  { href: '/green', label: 'Green Computing' },
  { href: '/pengaturan', label: 'Pengaturan' },
];

export function AppShell({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle?: string;
  children: (ctx: {
    auth: AuthMeResponse;
    refreshAuth: () => Promise<void>;
  }) => React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [auth, setAuth] = useState<AuthMeResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadAuth = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await apiFetch<AuthMeResponse>('/api/auth/me');
      setAuth(data);
    } catch (err) {
      if (err instanceof ApiClientError && err.status === 401) {
        router.replace(`/login?next=${encodeURIComponent(pathname)}`);
        return;
      }
      setError(
        err instanceof Error
          ? err.message
          : 'Gagal memuat sesi pengguna.',
      );
    } finally {
      setLoading(false);
    }
  }, [pathname, router]);

  useEffect(() => {
    let active = true;
    apiFetch<AuthMeResponse>('/api/auth/me')
      .then((data) => {
        if (!active) return;
        setAuth(data);
        setError(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        if (err instanceof ApiClientError && err.status === 401) {
          router.replace(`/login?next=${encodeURIComponent(pathname)}`);
          return;
        }
        setError(
          err instanceof Error ? err.message : 'Gagal memuat sesi pengguna.',
        );
        setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [pathname, router]);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await apiFetch<{ loggedOut: boolean }>('/api/auth/logout', {
        method: 'POST',
      });
      router.replace('/login');
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Gagal keluar dari akun.',
      );
    } finally {
      setLoggingOut(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas text-ink">
      <header className="no-print sticky top-0 z-30 border-b border-border bg-surface/95 backdrop-blur">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Link
              href="/dashboard"
              className="text-base font-bold tracking-tight text-solar"
            >
              SolarSmart
            </Link>
            {auth?.user.isDemo ? (
              <span className="rounded-full bg-amber-soft px-2.5 py-0.5 text-xs font-semibold text-amber">
                Demo
              </span>
            ) : null}
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            aria-expanded={menuOpen}
            aria-controls="mobile-nav"
            className="inline-flex min-h-10 items-center justify-center rounded-lg border border-border px-3 text-xs font-semibold text-ink lg:hidden"
          >
            {menuOpen ? 'Tutup Menu' : 'Menu'}
          </button>

          <nav
            aria-label="Navigasi utama"
            className="hidden items-center gap-1 lg:flex"
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
                    active
                      ? 'bg-solar-soft text-solar font-semibold'
                      : 'text-ink-muted hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>

          <div className="hidden items-center gap-3 lg:flex">
            {auth ? (
              <>
                <span className="max-w-36 truncate text-xs font-medium text-ink-muted">
                  {auth.user.name}
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="inline-flex min-h-9 items-center justify-center rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-muted disabled:opacity-60"
                >
                  {loggingOut ? 'Keluar...' : 'Keluar'}
                </button>
              </>
            ) : null}
          </div>
        </div>

        {menuOpen ? (
          <nav
            id="mobile-nav"
            aria-label="Navigasi seluler"
            className="border-t border-border bg-surface px-4 py-3 lg:hidden"
          >
            <div className="flex flex-col gap-1">
              {NAV_ITEMS.map((item) => {
                const active = pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMenuOpen(false)}
                    className={`rounded-lg px-3 py-2.5 text-sm font-medium ${
                      active
                        ? 'bg-solar-soft font-semibold text-solar'
                        : 'text-ink-muted hover:bg-surface-muted'
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </div>
            {auth ? (
              <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                <span className="truncate text-xs text-ink-muted">
                  {auth.user.name} ({auth.user.email})
                </span>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={loggingOut}
                  className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-ink"
                >
                  {loggingOut ? 'Keluar...' : 'Keluar'}
                </button>
              </div>
            ) : null}
          </nav>
        ) : null}
      </header>

      <main className="mx-auto max-w-6xl space-y-5 px-4 py-6 sm:px-6">
        <DataHonestyBanner />

        <div className="flex flex-col gap-1">
          <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
            {title}
          </h1>
          {subtitle ? (
            <p className="text-sm text-ink-muted">{subtitle}</p>
          ) : null}
        </div>

        {loading ? (
          <LoadingState label="Memverifikasi sesi akun..." />
        ) : error ? (
          <ErrorState
            title="Tidak dapat memuat aplikasi"
            message={error}
            onRetry={loadAuth}
          />
        ) : auth ? (
          children({ auth, refreshAuth: loadAuth })
        ) : null}
      </main>
    </div>
  );
}
