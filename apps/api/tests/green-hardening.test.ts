import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb, db } from '../src/config/db.js';
import { env, loadEnv } from '../src/config/env.js';
import { DEMO_EMAIL, seedDemoData } from '../src/db/seed.js';
import { recordAiUsageIncrement } from '../src/repositories/ai.repository.js';

describe('Fase 7: Halaman Green Computing, Seed Demo, dan Hardening', () => {
  const app = createApp();

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@test-f7.local').delete();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@test-f7.local').delete();
    await closeDb();
  });

  it('mengembalikan metrik Green Computing nyata yang terisolasi per pengguna', async () => {
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Pengguna Green',
        email: 'green@test-f7.local',
        password: 'passwordAman123',
      });
    const userId = reg.body.data.user.id as number;

    await recordAiUsageIncrement({
      userId,
      requestDelta: 2,
      cacheHitDelta: 3,
      tokensDelta: 450,
    });

    const greenRes = await agent.get('/api/green/metrics');
    expect(greenRes.status).toBe(200);
    expect(greenRes.body.data.ai.totalRequests).toBe(2);
    expect(greenRes.body.data.ai.totalCacheHits).toBe(3);
    expect(greenRes.body.data.ai.totalTokens).toBe(450);
    expect(greenRes.body.data.ai.cacheHitRatePercent).toBe(60);
    expect(greenRes.body.data.measurementNote).toContain('tidak ditampilkan');
  });

  it('seedDemoData membuat akun Demo dengan data cuaca, konsumsi, dan model prediksi valid', async () => {
    const summary = await seedDemoData();
    expect(summary.email).toBe(DEMO_EMAIL);
    expect(summary.weatherDays).toBe(365);
    expect(summary.consumptionDays).toBe(90);

    const demoUser = await db('users').where({ email: DEMO_EMAIL }).first();
    expect(Boolean(demoUser?.is_demo)).toBe(true);

    const demoAgent = request.agent(app);
    const login = await demoAgent
      .post('/api/auth/login')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        email: DEMO_EMAIL,
        password: process.env['DEMO_USER_PASSWORD']?.trim() || 'DemoSolar2026!',
      });
    expect(login.status).toBe(200);
    expect(login.body.data.user.isDemo).toBe(true);

    const greenRes = await demoAgent.get('/api/green/metrics');
    expect(greenRes.status).toBe(200);
    expect(greenRes.body.data.model.hasModel).toBe(true);
    expect(greenRes.body.data.model.trainMs).toBeGreaterThan(0);
    expect(greenRes.body.data.model.coefficientsBytes).toBeGreaterThan(50);
  });

  it('menerapkan security headers helmet, validasi origin PUT/DELETE, dan menolak JWT_SECRET placeholder di produksi', async () => {
    const health = await request(app).get('/api/health');
    expect(health.headers['x-powered-by']).toBeUndefined();
    expect(health.headers['x-content-type-options']).toBe('nosniff');
    expect(health.headers['x-frame-options']).toBe('SAMEORIGIN');

    const badPut = await request(app)
      .put('/api/installation')
      .set('Origin', 'https://evil.example')
      .send({});
    expect(badPut.status).toBe(403);

    const prevNodeEnv = process.env['NODE_ENV'];
    process.env['NODE_ENV'] = 'production';
    try {
      expect(() =>
        loadEnv({
          NODE_ENV: 'production',
          PORT: '4000',
          DATABASE_URL: 'mysql://u:p@db.example:3306/solarsmart',
          DATABASE_SSL: 'true',
          JWT_SECRET: 'ganti_dengan_string_acak_minimal_32_karakter_aman',
          WEB_ORIGIN: 'https://solarsmart.example',
        }),
      ).toThrow();
    } finally {
      process.env['NODE_ENV'] = prevNodeEnv;
    }
  });
});
