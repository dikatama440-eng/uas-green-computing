'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { AppShell } from '@/components/AppShell';
import { EmptyState, ErrorState, LoadingState } from '@/components/States';
import { apiFetch } from '@/lib/api';
import type {
  AiChatResponse,
  AiQuotaInfo,
  AiRecommendationsResponse,
  AiStatusResponse,
} from '@/lib/types';

interface ChatTurn {
  role: 'user' | 'assistant';
  content: string;
}

function AssistantContent() {
  const [quota, setQuota] = useState<AiQuotaInfo | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [statusError, setStatusError] = useState<string | null>(null);

  // Rekomendasi
  const [recLoading, setRecLoading] = useState(false);
  const [recData, setRecData] = useState<AiRecommendationsResponse | null>(null);
  const [recError, setRecError] = useState<string | null>(null);

  // Chatbot
  const [messages, setMessages] = useState<ChatTurn[]>([]);
  const [chatInput, setChatInput] = useState('');
  const [chatSending, setChatSending] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    apiFetch<AiStatusResponse>('/api/ai/status')
      .then((res) => {
        if (!active) return;
        setQuota({
          usedToday: res.usedToday,
          limitDaily: res.limitDaily,
          remainingToday: res.remainingToday,
        });
        setLoadingStatus(false);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setStatusError(
          err instanceof Error ? err.message : 'Gagal memuat status kuota AI.',
        );
        setLoadingStatus(false);
      });

    return () => {
      active = false;
    };
  }, []);

  async function handleGenerateRecommendations() {
    setRecLoading(true);
    setRecError(null);
    try {
      const res = await apiFetch<AiRecommendationsResponse>(
        '/api/ai/recommendations',
        { method: 'POST' },
      );
      setRecData(res);
      setQuota(res.quota);
    } catch (err) {
      setRecError(
        err instanceof Error
          ? err.message
          : 'Gagal mengambil rekomendasi energi.',
      );
    } finally {
      setRecLoading(false);
    }
  }

  async function handleSendChat(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = chatInput.trim();
    if (!trimmed) return;
    if (trimmed.length > 500) {
      setChatError('Pesan maksimal 500 karakter.');
      return;
    }

    setChatError(null);
    const nextHistory: ChatTurn[] = [
      ...messages,
      { role: 'user', content: trimmed },
    ];
    const windowToSend = nextHistory.slice(-4);

    setMessages(nextHistory);
    setChatInput('');
    setChatSending(true);

    try {
      const res = await apiFetch<AiChatResponse>('/api/ai/chat', {
        method: 'POST',
        body: JSON.stringify({ messages: windowToSend }),
      });
      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: res.reply },
      ]);
      setQuota(res.quota);
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : 'Layanan asisten energi sedang tidak tersedia.',
      );
    } finally {
      setChatSending(false);
    }
  }

  if (loadingStatus) {
    return <LoadingState label="Memuat status asisten energi..." />;
  }

  if (statusError) {
    return (
      <ErrorState
        title="Gagal memuat Asisten AI"
        message={statusError}
        onRetry={() => window.location.reload()}
      />
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4 text-xs shadow-sm">
        <p className="text-ink-muted">
          Privasi dan Keandalan AI: hanya ringkasan angka agregat yang dikirim ke
          model bahasa (tanpa email, nama, atau koordinat).
        </p>
        {quota ? (
          <p className="font-semibold tabular-nums text-ink">
            Kuota AI hari ini: {quota.usedToday} / {quota.limitDaily} (sisa{' '}
            {quota.remainingToday})
          </p>
        ) : null}
      </div>

      {/* Bagian F7: 3 Rekomendasi Hemat Energi */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="text-base font-semibold text-ink">
              Rekomendasi Hemat Energi (3 Saran)
            </h2>
            <p className="mt-1 text-xs text-ink-muted">
              Dihitung berdasarkan ringkasan 30 hari, 7 hari, dan prediksi terbaru
              rumah Anda. Hasil identik disajikan ulang dari cache tanpa memakan kuota.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleGenerateRecommendations()}
            disabled={recLoading}
            className="inline-flex min-h-11 shrink-0 items-center justify-center rounded-lg bg-solar px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-solar-hover disabled:opacity-60"
          >
            {recLoading ? 'Menyusun Saran...' : 'Buat Rekomendasi'}
          </button>
        </div>

        {recError ? (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-danger/30 bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger"
          >
            {recError}
          </div>
        ) : null}

        {recData ? (
          <div className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center gap-2 text-xs">
              <span
                className={`rounded-full px-2.5 py-1 font-semibold ${
                  recData.source === 'fallback'
                    ? 'bg-amber-soft text-amber'
                    : 'bg-solar-soft text-solar'
                }`}
              >
                {recData.label}
              </span>
              {recData.tokens > 0 ? (
                <span className="tabular-nums text-ink-muted">
                  Token: {recData.tokens}
                </span>
              ) : null}
              {recData.warning ? (
                <span className="text-ink-muted">{recData.warning}</span>
              ) : null}
            </div>

            <div className="grid gap-4 md:grid-cols-3">
              {recData.recommendations.map((item, idx) => (
                <article
                  key={`${idx}-${item.title}`}
                  className="flex flex-col justify-between rounded-xl border border-border bg-surface-muted/60 p-4"
                >
                  <div>
                    <p className="text-xs font-semibold text-solar">
                      Rekomendasi {idx + 1}
                    </p>
                    <h3 className="mt-1 text-sm font-bold text-ink">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-xs leading-relaxed text-ink-muted">
                      {item.reason}
                    </p>
                  </div>
                  <div className="mt-3 border-t border-border pt-2.5 text-xs text-ink">
                    <span className="font-semibold">Langkah: </span>
                    {item.action}
                  </div>
                </article>
              ))}
            </div>
          </div>
        ) : (
          <div className="mt-4">
            <EmptyState
              title="Belum ada rekomendasi dimuat"
              description="Klik tombol Buat Rekomendasi untuk menghasilkan 3 saran penghematan energi berdasarkan angka rumah Anda."
            />
          </div>
        )}
      </section>

      {/* Bagian F8: Chatbot Energi */}
      <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm sm:p-6">
        <h2 className="text-base font-semibold text-ink">Chatbot Energi</h2>
        <p className="mt-1 text-xs text-ink-muted">
          Tanyakan seputar energi panel surya, efisiensi listrik rumah, dan ringkasan
          data Anda. Topik di luar energi akan ditolak.
        </p>

        <div
          aria-live="polite"
          className="mt-4 max-h-80 space-y-3 overflow-y-auto rounded-xl border border-border bg-canvas p-4"
        >
          {messages.length === 0 ? (
            <p className="text-xs text-ink-muted">
              Belum ada percakapan. Contoh pertanyaan: Mengapa cakupan surya saya masih
              di bawah 60% atau kapan waktu terbaik menyalakan mesin cuci?
            </p>
          ) : (
            messages.map((msg, idx) => (
              <div
                key={idx}
                className={`rounded-xl px-3.5 py-2.5 text-sm whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'ml-auto max-w-[85%] bg-solar text-white'
                    : 'mr-auto max-w-[85%] border border-border bg-surface text-ink'
                }`}
              >
                <p className="mb-1 text-[11px] font-semibold opacity-80">
                  {msg.role === 'user' ? 'Anda' : 'Asisten SolarSmart'}
                </p>
                <p>{msg.content}</p>
              </div>
            ))
          )}
        </div>

        {chatError ? (
          <div
            role="alert"
            className="mt-3 rounded-lg border border-danger/30 bg-danger-soft/60 px-3.5 py-2.5 text-sm text-danger"
          >
            {chatError}
          </div>
        ) : null}

        <form onSubmit={handleSendChat} className="mt-4 space-y-3" noValidate>
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="chat-input"
                className="block text-sm font-medium text-ink"
              >
                Pertanyaan Energi
              </label>
              <span className="text-xs tabular-nums text-ink-muted">
                {chatInput.length} / 500
              </span>
            </div>
            <textarea
              id="chat-input"
              rows={3}
              maxLength={500}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Tulis pertanyaan tentang produksi surya, konsumsi, atau penghematan listrik..."
              className="mt-1.5 block w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-ink outline-none focus:border-solar focus:ring-2 focus:ring-solar/20"
            />
          </div>

          <button
            type="submit"
            disabled={chatSending || chatInput.trim().length === 0}
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-solar px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-solar-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {chatSending ? 'Mengirim...' : 'Kirim Pertanyaan'}
          </button>
        </form>
      </section>
    </div>
  );
}

export default function AsistenPage() {
  return (
    <AppShell
      title="Asisten Energi AI"
      subtitle="Rekomendasi hemat energi dan tanya jawab berbasis ringkasan angka instalasi Anda."
    >
      {({ auth }) =>
        auth.installation ? (
          <AssistantContent />
        ) : (
          <EmptyState
            title="Profil instalasi belum diatur"
            description="Lengkapi profil instalasi di Pengaturan sebelum menggunakan Rekomendasi dan Chatbot Energi."
            actionHref="/pengaturan"
            actionLabel="Buka Pengaturan"
          />
        )
      }
    </AppShell>
  );
}
