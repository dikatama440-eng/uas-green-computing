import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb, db } from '../src/config/db.js';
import { env } from '../src/config/env.js';

describe('Fase 2: Auth & Profil Instalasi (Isolasi Pengguna)', () => {
  const app = createApp();

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@test-f2.local').delete();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@test-f2.local').delete();
    await closeDb();
  });

  it('menolak registrasi jika kata sandi kurang dari 8 karakter', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Budi',
        email: 'pendek@test-f2.local',
        password: '1234567',
      });

    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION_ERROR');
  });

  it('mendaftar, login, memeriksa cookie httpOnly, dan logout', async () => {
    const regRes = await request(app)
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Siti Surya',
        email: 'siti@test-f2.local',
        password: 'passwordAman123',
      });

    expect(regRes.status).toBe(201);
    expect(regRes.body.data.user.email).toBe('siti@test-f2.local');
    expect(regRes.body.data.user.password_hash).toBeUndefined();

    const setCookies = regRes.get('set-cookie');
    expect(Array.isArray(setCookies)).toBe(true);
    const cookieHeader = Array.isArray(setCookies) ? (setCookies[0] ?? '') : '';
    expect(cookieHeader).toContain('solarsmart_session=');
    expect(cookieHeader).toContain('HttpOnly');
    expect(cookieHeader).toContain('SameSite=Lax');

    const agent = request.agent(app);
    const loginRes = await agent
      .post('/api/auth/login')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        email: 'siti@test-f2.local',
        password: 'passwordAman123',
      });
    expect(loginRes.status).toBe(200);

    const meRes = await agent.get('/api/auth/me');
    expect(meRes.status).toBe(200);
    expect(meRes.body.data.user.email).toBe('siti@test-f2.local');
    expect(meRes.body.data.installation).toBeNull();

    const logoutRes = await agent
      .post('/api/auth/logout')
      .set('Origin', env.WEB_ORIGIN);
    expect(logoutRes.status).toBe(200);

    const meAfterLogout = await agent.get('/api/auth/me');
    expect(meAfterLogout.status).toBe(401);
  });

  it('menolak akses tanpa autentikasi dan token JWT yang dipalsukan', async () => {
    const noAuth = await request(app).get('/api/installation');
    expect(noAuth.status).toBe(401);

    const forgedToken = jwt.sign({ sub: '1' }, 'wrong-secret-key-wrong-secret-key-1234', {
      algorithm: 'HS256',
    });
    const forgedRes = await request(app)
      .get('/api/installation')
      .set('Cookie', [`solarsmart_session=${forgedToken}`]);
    expect(forgedRes.status).toBe(401);
  });

  it('mengisolasi profil instalasi antar pengguna dan menghapus data lama saat lokasi berubah', async () => {
    const agentA = request.agent(app);
    const agentB = request.agent(app);

    const regA = await agentA
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Pengguna A',
        email: 'usera@test-f2.local',
        password: 'passwordAmanA123',
      });
    expect(regA.status).toBe(201);

    const regB = await agentB
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Pengguna B',
        email: 'userb@test-f2.local',
        password: 'passwordAmanB123',
      });
    expect(regB.status).toBe(201);

    const putA = await agentA
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Atap Rumah A',
        latitude: -6.2088,
        longitude: 106.8456,
        capacityKwp: 3.5,
      });
    expect(putA.status).toBe(200);
    expect(putA.body.data.installation.performanceRatio).toBe(0.75);
    expect(putA.body.data.installation.emissionFactor).toBe(0.87);

    // Pengguna B tidak boleh melihat instalasi Pengguna A
    const getB = await agentB.get('/api/installation');
    expect(getB.status).toBe(200);
    expect(getB.body.data.installation).toBeNull();

    // Pengguna B juga ditolak jika mencoba memakai token dengan userId A tapi signature salah
    const forgedA = jwt.sign(
      { sub: String(regA.body.data.user.id) },
      'salah-secret-123456789012345678901234',
    );
    const hijackRes = await request(app)
      .get('/api/installation')
      .set('Cookie', [`solarsmart_session=${forgedA}`]);
    expect(hijackRes.status).toBe(401);

    // Pengguna B menyimpan instalasinya sendiri; data Pengguna A tetap aman
    const putB = await agentB
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Atap Rumah B',
        latitude: -7.2575,
        longitude: 112.7521,
        capacityKwp: 2.0,
      });
    expect(putB.status).toBe(200);

    const instAId = putA.body.data.installation.id as number;
    const instBId = putB.body.data.installation.id as number;
    expect(instAId).not.toBe(instBId);

    // Simulasikan data cuaca, model, dan prediksi untuk A dan B
    await db('weather_daily').insert([
      { installation_id: instAId, date: '2026-12-01', ghi: 4.5, temp_c: 29.1 },
      { installation_id: instBId, date: '2026-12-01', ghi: 5.1, temp_c: 30.2 },
    ]);
    await db('forecast_models').insert([
      {
        installation_id: instAId,
        coefficients: JSON.stringify({ weights: [1] }),
        mae_model: 0.4,
        mae_baseline: 0.5,
        method: 'ridge',
        train_rows: 200,
        train_ms: 12,
        trained_until: '2026-12-01',
      },
      {
        installation_id: instBId,
        coefficients: JSON.stringify({ weights: [1] }),
        mae_model: 0.4,
        mae_baseline: 0.5,
        method: 'ridge',
        train_rows: 200,
        train_ms: 12,
        trained_until: '2026-12-01',
      },
    ]);
    await db('forecasts').insert([
      {
        installation_id: instAId,
        target_date: '2026-12-02',
        ghi: 4.6,
        kwh: 12.0,
        method: 'ridge',
        latency_ms: 5,
      },
      {
        installation_id: instBId,
        target_date: '2026-12-02',
        ghi: 5.0,
        kwh: 7.5,
        method: 'ridge',
        latency_ms: 5,
      },
    ]);

    // Pengguna A mengubah lokasi -> data cuaca, model, prediksi A terhapus, B tetap utuh
    const moveA = await agentA
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Atap Rumah A Pindah',
        latitude: -6.9175,
        longitude: 107.6191,
        capacityKwp: 3.5,
      });
    expect(moveA.status).toBe(200);
    expect(moveA.body.data.locationChanged).toBe(true);

    const weatherA = await db('weather_daily').where({ installation_id: instAId });
    const modelsA = await db('forecast_models').where({ installation_id: instAId });
    const forecastsA = await db('forecasts').where({ installation_id: instAId });
    expect(weatherA).toHaveLength(0);
    expect(modelsA).toHaveLength(0);
    expect(forecastsA).toHaveLength(0);

    const weatherB = await db('weather_daily').where({ installation_id: instBId });
    const modelsB = await db('forecast_models').where({ installation_id: instBId });
    const forecastsB = await db('forecasts').where({ installation_id: instBId });
    expect(weatherB).toHaveLength(1);
    expect(modelsB).toHaveLength(1);
    expect(forecastsB).toHaveLength(1);
  });
});
