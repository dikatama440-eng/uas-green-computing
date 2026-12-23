import request from 'supertest';
import { afterAll, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb } from '../src/config/db.js';
import { env } from '../src/config/env.js';

describe('API Health & Keamanan Dasar', () => {
  const app = createApp();

  afterAll(async () => {
    await closeDb();
  });

  it('GET /api/health mengembalikan status ok dan database connected', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.data.status).toBe('ok');
    expect(res.body.data.database).toBe('connected');
  });

  it('menolak request mutasi jika Origin tidak sesuai WEB_ORIGIN', async () => {
    const res = await request(app)
      .post('/api/tidak-ada')
      .set('Origin', 'https://attacker.example')
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('INVALID_ORIGIN');
  });

  it('mengembalikan 404 format standar jika endpoint tidak ditemukan', async () => {
    const res = await request(app)
      .post('/api/tidak-ada')
      .set('Origin', env.WEB_ORIGIN)
      .send({});
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
