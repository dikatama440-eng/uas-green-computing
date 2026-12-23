import {
  APIConnectionTimeoutError,
  InternalServerError,
  RateLimitError,
} from 'groq-sdk';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb, db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import { recordAiUsageIncrement } from '../src/repositories/ai.repository.js';
import {
  AI_DAILY_QUOTA,
  generateRecommendationsForUser,
  runEnergyChatForUser,
  type AiClientLike,
} from '../src/services/ai.service.js';
import { getTodayIsoDate } from '../src/utils/date.js';

function makeCompletion(content: string, totalTokens = 210) {
  return {
    id: 'chatcmpl-test',
    created: Math.floor(Date.now() / 1000),
    model: 'openai/gpt-oss-20b',
    object: 'chat.completion' as const,
    choices: [
      {
        index: 0,
        finish_reason: 'stop' as const,
        logprobs: null,
        message: {
          role: 'assistant' as const,
          content,
        },
      },
    ],
    usage: {
      prompt_tokens: 120,
      completion_tokens: totalTokens - 120,
      total_tokens: totalTokens,
    },
  };
}

describe('Fase 6: Integrasi Groq AI (Mock, Fallback, Kuota, Privasi)', () => {
  const app = createApp();

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@test-f6.local').delete();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@test-f6.local').delete();
    await closeDb();
  });

  async function setupUser(email: string) {
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Rahasia Nama Pemilik',
        email,
        password: 'passwordAman123',
      });
    const userId = reg.body.data.user.id as number;

    const inst = await agent
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Rahasia Lokasi Rumah Rahasia',
        latitude: -6.2088,
        longitude: 106.8456,
        capacityKwp: 3.0,
        performanceRatio: 0.75,
        emissionFactor: 0.87,
      });
    const installationId = inst.body.data.installation.id as number;

    await db('weather_daily').insert({
      installation_id: installationId,
      date: '2026-12-20',
      ghi: 4.8,
      temp_c: 29.0,
    });
    await db('consumptions').insert({
      installation_id: installationId,
      date: '2026-12-20',
      kwh: 12.0,
    });

    return { agent, userId, installationId };
  }

  it('memanggil Groq sukses, menjaga privasi tanpa PII, dan menyimpan ke cache', async () => {
    const { userId } = await setupUser('sukses@test-f6.local');

    const validJson = JSON.stringify({
      recommendations: [
        {
          title: 'Optimalkan beban siang hari',
          reason: 'Estimasi produksi harian mencapai 10.8 kWh.',
          action: 'Operasikan mesin cuci pukul 11.00 sampai 14.00.',
        },
        {
          title: 'Kurangi konsumsi siaga malam',
          reason: 'Konsumsi harian 12.0 kWh melebihi produksi.',
          action: 'Matikan perangkat elektronik yang tidak terpakai.',
        },
        {
          title: 'Periksa kebersihan panel rutin',
          reason: 'Performance ratio 0.75 perlu dijaga konsisten.',
          action: 'Bersihkan debu panel surya setiap bulan.',
        },
      ],
    });

    const createCompletion = vi.fn<AiClientLike['createCompletion']>().mockResolvedValue(
      makeCompletion(validJson, 320),
    );
    const mockClient: AiClientLike = { createCompletion };

    const first = await generateRecommendationsForUser(userId, {
      client: mockClient,
    });
    expect(first.source).toBe('ai');
    expect(first.label).toBe('Rekomendasi AI');
    expect(first.recommendations).toHaveLength(3);
    expect(first.tokens).toBe(320);

    // Verifikasi parameter model & privasi
    const callArgs = createCompletion.mock.calls[0]?.[0];
    expect(callArgs?.reasoning_effort).toBe('low');
    expect(callArgs?.include_reasoning).toBe(false);
    expect(callArgs?.max_completion_tokens).toBe(900);

    const serializedPrompt = JSON.stringify(callArgs?.messages ?? []);
    expect(serializedPrompt).not.toContain('sukses@test-f6.local');
    expect(serializedPrompt).not.toContain('Rahasia Nama Pemilik');
    expect(serializedPrompt).not.toContain('Rahasia Lokasi Rumah Rahasia');
    expect(serializedPrompt).not.toContain('-6.2088');
    expect(serializedPrompt).not.toContain('106.8456');

    // Panggilan kedua dengan ringkasan identik -> harus dari cache tanpa memanggil Groq lagi
    const second = await generateRecommendationsForUser(userId, {
      client: mockClient,
    });
    expect(second.source).toBe('cache');
    expect(createCompletion).toHaveBeenCalledTimes(1);
  });

  it('menangani 429 retry-after, 5xx, timeout, dan JSON rusak dengan fallback saran otomatis', async () => {
    const { userId } = await setupUser('fallback@test-f6.local');

    // 1) 429 dengan retry-after besar (60 detik) -> langsung hormati retry-after & fallback
    const rateLimitedClient: AiClientLike = {
      createCompletion: vi.fn().mockRejectedValue(
        new RateLimitError(
          429,
          { error: 'rate limited' },
          'Rate limited',
          new Headers({ 'retry-after': '60' }),
        ),
      ),
    };
    const res429 = await generateRecommendationsForUser(userId, {
      client: rateLimitedClient,
    });
    expect(res429.source).toBe('fallback');
    expect(res429.label).toBe('Saran otomatis (bukan AI)');
    expect(res429.recommendations).toHaveLength(3);

    // 2) 429 dengan retry-after pendek (0 detik) -> retry sekali lalu sukses
    const validReply = JSON.stringify({
      recommendations: [
        { title: 'Saran 1', reason: 'Alasan 1 cukup jelas.', action: 'Aksi 1 dilakukan.' },
        { title: 'Saran 2', reason: 'Alasan 2 cukup jelas.', action: 'Aksi 2 dilakukan.' },
        { title: 'Saran 3', reason: 'Alasan 3 cukup jelas.', action: 'Aksi 3 dilakukan.' },
      ],
    });
    const retryOnceFn = vi
      .fn<AiClientLike['createCompletion']>()
      .mockRejectedValueOnce(
        new RateLimitError(
          429,
          { error: 'rate limited' },
          'Rate limited',
          new Headers({ 'retry-after': '0' }),
        ),
      )
      .mockResolvedValueOnce(makeCompletion(validReply, 190));

    const resRetryOk = await generateRecommendationsForUser(userId, {
      client: { createCompletion: retryOnceFn },
    });
    expect(retryOnceFn).toHaveBeenCalledTimes(2);
    expect(resRetryOk.source).toBe('ai');

    // Bersihkan cache agar pengujian berikutnya memanggil client mock lagi
    await db('ai_cache').where({ user_id: userId }).delete();

    // 3) Timeout
    const timeoutClient: AiClientLike = {
      createCompletion: vi.fn().mockRejectedValue(
        new APIConnectionTimeoutError({ message: 'Request timed out' }),
      ),
    };
    const resTimeout = await generateRecommendationsForUser(userId, {
      client: timeoutClient,
    });
    expect(resTimeout.source).toBe('fallback');
    expect(resTimeout.label).toBe('Saran otomatis (bukan AI)');

    // 4) JSON rusak / tidak sesuai skema Zod
    const brokenJsonClient: AiClientLike = {
      createCompletion: vi
        .fn()
        .mockResolvedValue(makeCompletion('{json rusak tidak valid')),
    };
    const resBroken = await generateRecommendationsForUser(userId, {
      client: brokenJsonClient,
    });
    expect(resBroken.source).toBe('fallback');
    expect(resBroken.label).toBe('Saran otomatis (bukan AI)');

    // 5) 5xx InternalServerError pada chat -> 503 layanan tidak tersedia
    const err500Client: AiClientLike = {
      createCompletion: vi.fn().mockRejectedValue(
        new InternalServerError(500, { error: 'server error' }, 'Server error', new Headers()),
      ),
    };
    await expect(
      runEnergyChatForUser(
        userId,
        [{ role: 'user', content: 'Berapa estimasi produksi saya?' }],
        { client: err500Client },
      ),
    ).rejects.toMatchObject({
      statusCode: 503,
      code: 'AI_SERVICE_UNAVAILABLE',
    });
  });

  it('membatasi kuota 20 permintaan per hari, panjang chat 500 karakter, dan maksimal 4 pesan terakhir', async () => {
    const { agent, userId } = await setupUser('kuota@test-f6.local');

    // Pesan > 500 karakter ditolak oleh endpoint
    const tooLongRes = await agent
      .post('/api/ai/chat')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        messages: [{ role: 'user', content: 'a'.repeat(501) }],
      });
    expect(tooLongRes.status).toBe(400);

    // Chat mengirim maksimal 4 pesan terakhir ke Groq
    const chatFn = vi
      .fn<AiClientLike['createCompletion']>()
      .mockResolvedValue(makeCompletion('Estimasi produksi 30 hari terakhir adalah 10.8 kWh.', 150));
    const chatRes = await runEnergyChatForUser(
      userId,
      [
        { role: 'user', content: 'Pesan 1' },
        { role: 'assistant', content: 'Balas 1' },
        { role: 'user', content: 'Pesan 2' },
        { role: 'assistant', content: 'Balas 2' },
        { role: 'user', content: 'Pesan 3' },
      ],
      { client: { createCompletion: chatFn } },
    );
    expect(chatRes.reply).toContain('10.8 kWh');
    const sentMessages = chatFn.mock.calls[0]?.[0].messages ?? [];
    // 1 system prompt + maks 4 pesan riwayat = 5
    expect(sentMessages).toHaveLength(5);

    // Habiskan sisa kuota hari ini menjadi 20
    await recordAiUsageIncrement({
      userId,
      date: getTodayIsoDate(),
      requestDelta: AI_DAILY_QUOTA - 1,
    });

    await expect(
      generateRecommendationsForUser(userId, {
        client: { createCompletion: chatFn },
      }),
    ).rejects.toMatchObject({
      statusCode: 429,
      code: 'AI_QUOTA_EXCEEDED',
    });

    await expect(
      runEnergyChatForUser(
        userId,
        [{ role: 'user', content: 'Bagaimana efisiensi rumah saya?' }],
        { client: { createCompletion: chatFn } },
      ),
    ).rejects.toMatchObject({
      statusCode: 429,
      code: 'AI_QUOTA_EXCEEDED',
    });
  });

  it.skipIf(!env.GROQ_API_KEY)(
    'uji nyata ke Groq API (memerlukan GROQ_API_KEY aktif)',
    async () => {
      const { userId } = await setupUser('real-groq@test-f6.local');
      const res = await generateRecommendationsForUser(userId);
      expect(res.source).toBe('ai');
      expect(res.recommendations).toHaveLength(3);
      expect(res.tokens).toBeGreaterThan(0);
    },
    30_000,
  );
});
