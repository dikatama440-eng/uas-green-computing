import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { closeDb, db } from '../src/config/db.js';
import { env } from '../src/config/env.js';
import {
  parseNasaPowerPayload,
  syncWeatherForUser,
} from '../src/services/weather.service.js';

describe('Fase 3: Cuaca NASA POWER & Data Konsumsi', () => {
  const app = createApp();

  beforeEach(async () => {
    await db('users').where('email', 'like', '%@test-f3.local').delete();
  });

  afterAll(async () => {
    await db('users').where('email', 'like', '%@test-f3.local').delete();
    await closeDb();
  });

  async function createAuthenticatedUserWithInstallation(email: string) {
    const agent = request.agent(app);
    const reg = await agent
      .post('/api/auth/register')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Penguji Cuaca',
        email,
        password: 'passwordAman123',
      });
    expect(reg.status).toBe(201);

    const inst = await agent
      .put('/api/installation')
      .set('Origin', env.WEB_ORIGIN)
      .send({
        name: 'Rumah Uji Jakarta',
        latitude: -6.2088,
        longitude: 106.8456,
        capacityKwp: 2.5,
      });
    expect(inst.status).toBe(200);

    return {
      agent,
      userId: reg.body.data.user.id as number,
      installationId: inst.body.data.installation.id as number,
    };
  }

  it('parseNasaPowerPayload tidak pernah menyimpan -999 sebagai angka dan membuang trailing kosong', () => {
    const parsed = parseNasaPowerPayload({
      properties: {
        parameter: {
          ALLSKY_SFC_SW_DWN: {
            '20261201': 4.52,
            '20261202': -999,
            '20261203': 3.81,
            '20261204': -999,
          },
          T2M: {
            '20261201': 28.4,
            '20261202': 27.9,
            '20261203': -999,
            '20261204': -999,
          },
        },
      },
    });

    expect(parsed).toEqual([
      { date: '2026-12-01', ghi: 4.52, tempC: 28.4 },
      { date: '2026-12-02', ghi: null, tempC: 27.9 },
      { date: '2026-12-03', ghi: 3.81, tempC: null },
    ]);
  });

  it('melakukan retry dan fallback ke cache jika NASA POWER gagal', async () => {
    const { userId, installationId } =
      await createAuthenticatedUserWithInstallation('cache@test-f3.local');

    // Sinkron awal dengan fetch mock sukses
    const mockSuccessFetch = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          properties: {
            parameter: {
              ALLSKY_SFC_SW_DWN: { '20261210': 4.8 },
              T2M: { '20261210': 29.1 },
            },
          },
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const firstSync = await syncWeatherForUser(userId, {
      fetchFn: mockSuccessFetch,
      today: '2026-12-12',
    });
    expect(firstSync.synced).toBe(true);
    expect(firstSync.savedCount).toBe(1);

    // Simulasikan hari baru gagal setelah 2 retry -> fallback ke cache
    const failingFetch = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response('upstream error', { status: 503 }));

    const fallbackSync = await syncWeatherForUser(userId, {
      fetchFn: failingFetch,
      today: '2026-12-15',
    });
    expect(failingFetch).toHaveBeenCalledTimes(3); // 1 awal + 2 retry
    expect(fallbackSync.synced).toBe(false);
    expect(fallbackSync.fromCache).toBe(true);
    expect(fallbackSync.summary.totalDays).toBe(1);

    const stored = await db('weather_daily').where({ installation_id: installationId });
    expect(stored).toHaveLength(1);
  });

  it('melakukan sinkronisasi nyata ke NASA POWER (3 tahun) dan sinkron berikutnya inkremental', async () => {
    const { agent, installationId } =
      await createAuthenticatedUserWithInstallation('nasa-real@test-f3.local');

    const sync1 = await agent
      .post('/api/weather/sync')
      .set('Origin', env.WEB_ORIGIN);

    expect(sync1.status).toBe(200);
    expect(sync1.body.data.synced).toBe(true);
    expect(sync1.body.data.summary.totalDays).toBeGreaterThan(900);

    const invalidRows = await db('weather_daily')
      .where({ installation_id: installationId })
      .andWhere((qb) => {
        qb.where('ghi', '<=', -900).orWhere('temp_c', '<=', -900);
      });
    expect(invalidRows).toHaveLength(0);

    // Hapus 3 hari terakhir agar sinkron kedua hanya mengambil rentang baru
    const latestDate = sync1.body.data.summary.latestDate as string;
    await db('weather_daily')
      .where({ installation_id: installationId })
      .andWhere('date', '>=', latestDate)
      .delete();

    const sync2 = await agent
      .post('/api/weather/sync')
      .set('Origin', env.WEB_ORIGIN);

    expect(sync2.status).toBe(200);
    expect(sync2.body.data.synced).toBe(true);
    const nextStartDate = sync2.body.data.requestedRange.startDate as string;
    expect(nextStartDate <= latestDate).toBe(true);
    expect(nextStartDate > '2025-01-01').toBe(true);
  }, 30_000);

  it('mengelola CRUD konsumsi, menolak tanggal masa depan & duplikat, mengisolasi antar user, dan mengimpor CSV', async () => {
    const userA = await createAuthenticatedUserWithInstallation('konsumsi-a@test-f3.local');
    const userB = await createAuthenticatedUserWithInstallation('konsumsi-b@test-f3.local');

    // Tanggal masa depan ditolak
    const futureRes = await userA.agent
      .post('/api/consumptions')
      .set('Origin', env.WEB_ORIGIN)
      .send({ date: '2099-01-01', kwh: 10 });
    expect(futureRes.status).toBe(400);
    expect(futureRes.body.error.code).toBe('FUTURE_DATE_FORBIDDEN');

    // Buat konsumsi valid
    const createRes = await userA.agent
      .post('/api/consumptions')
      .set('Origin', env.WEB_ORIGIN)
      .send({ date: '2026-12-10', kwh: 14.25 });
    expect(createRes.status).toBe(201);
    const createdId = createRes.body.data.item.id as number;

    // Duplikat tanggal ditolak
    const dupRes = await userA.agent
      .post('/api/consumptions')
      .set('Origin', env.WEB_ORIGIN)
      .send({ date: '2026-12-10', kwh: 11 });
    expect(dupRes.status).toBe(409);

    // User B tidak bisa mengubah atau menghapus data User A
    const hijackPut = await userB.agent
      .put(`/api/consumptions/${createdId}`)
      .set('Origin', env.WEB_ORIGIN)
      .send({ date: '2026-12-10', kwh: 99 });
    expect(hijackPut.status).toBe(404);

    const hijackDel = await userB.agent
      .delete(`/api/consumptions/${createdId}`)
      .set('Origin', env.WEB_ORIGIN);
    expect(hijackDel.status).toBe(404);

    // Update milik sendiri berhasil
    const updateRes = await userA.agent
      .put(`/api/consumptions/${createdId}`)
      .set('Origin', env.WEB_ORIGIN)
      .send({ date: '2026-12-10', kwh: 15.5 });
    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.item.kwh).toBe(15.5);

    // Impor CSV campuran baris valid dan tidak valid
    const csvPayload = [
      'date,kwh',
      '2026-12-08,12.4',
      '2026-12-09,13.1',
      '2026-12-10,9.0', // duplikat dengan database
      '2026-12-08,10.0', // duplikat dalam CSV
      '2099-05-01,8.0', // masa depan
      '2026-02-30,7.0', // tanggal kalender tidak valid
      '2026-12-07,-5', // negatif
      '2026-12-06,bukan_angka',
    ].join('\n');

    const importRes = await userA.agent
      .post('/api/consumptions/import')
      .set('Origin', env.WEB_ORIGIN)
      .send({ csv: csvPayload });

    expect(importRes.status).toBe(200);
    expect(importRes.body.data.importedCount).toBe(2);
    expect(importRes.body.data.failedCount).toBe(6);
    expect(importRes.body.data.failedRows).toHaveLength(6);

    // Header CSV salah ditolak
    const badHeader = await userA.agent
      .post('/api/consumptions/import')
      .set('Origin', env.WEB_ORIGIN)
      .send({ csv: 'tanggal,pemakaian\n2026-12-01,10' });
    expect(badHeader.status).toBe(400);
    expect(badHeader.body.error.code).toBe('INVALID_CSV_HEADER');

    // Payload > 1 MB ditolak
    const bigLine = '2026-12-01,10.5\n'.repeat(80_000);
    const tooLarge = await userA.agent
      .post('/api/consumptions/import')
      .set('Origin', env.WEB_ORIGIN)
      .send({ csv: `date,kwh\n${bigLine}` });
    expect(tooLarge.status).toBe(413);

    // List paginasi
    const listRes = await userA.agent.get('/api/consumptions?page=1&limit=2');
    expect(listRes.status).toBe(200);
    expect(listRes.body.data.items).toHaveLength(2);
    expect(listRes.body.data.pagination.total).toBe(3);
    expect(listRes.body.data.pagination.totalPages).toBe(2);

    // Hapus milik sendiri berhasil
    const delRes = await userA.agent
      .delete(`/api/consumptions/${createdId}`)
      .set('Origin', env.WEB_ORIGIN);
    expect(delRes.status).toBe(200);
  });
});
