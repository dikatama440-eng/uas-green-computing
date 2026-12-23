import type { Knex } from 'knex';
import { db } from '../config/db.js';

interface InstallationRow {
  id: number;
  user_id: number;
  name: string;
  latitude: string | number;
  longitude: string | number;
  capacity_kwp: string | number;
  performance_ratio: string | number;
  emission_factor: string | number;
  created_at: string;
  updated_at: string;
}

export interface Installation {
  id: number;
  userId: number;
  name: string;
  latitude: number;
  longitude: number;
  capacityKwp: number;
  performanceRatio: number;
  emissionFactor: number;
  createdAt: string;
  updatedAt: string;
}

function mapInstallation(row: InstallationRow): Installation {
  return {
    id: Number(row.id),
    userId: Number(row.user_id),
    name: row.name,
    latitude: Number(row.latitude),
    longitude: Number(row.longitude),
    capacityKwp: Number(row.capacity_kwp),
    performanceRatio: Number(row.performance_ratio),
    emissionFactor: Number(row.emission_factor),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export async function findInstallationByUserId(
  userId: number,
  trx: Knex.Transaction | Knex = db,
): Promise<Installation | null> {
  const row = await trx<InstallationRow>('installations')
    .where({ user_id: userId })
    .first();
  return row ? mapInstallation(row) : null;
}

export async function upsertInstallationForUser(
  userId: number,
  input: {
    name: string;
    latitude: number;
    longitude: number;
    capacityKwp: number;
    performanceRatio: number;
    emissionFactor: number;
  },
): Promise<{ installation: Installation; locationChanged: boolean }> {
  return db.transaction(async (trx) => {
    const existing = await findInstallationByUserId(userId, trx);

    if (!existing) {
      const [insertedId] = await trx('installations').insert({
        user_id: userId,
        name: input.name,
        latitude: input.latitude,
        longitude: input.longitude,
        capacity_kwp: input.capacityKwp,
        performance_ratio: input.performanceRatio,
        emission_factor: input.emissionFactor,
      });

      const created = await trx<InstallationRow>('installations')
        .where({ id: Number(insertedId), user_id: userId })
        .first();
      if (!created) {
        throw new Error('Gagal membuat profil instalasi.');
      }
      return { installation: mapInstallation(created), locationChanged: false };
    }

    const locationChanged =
      Math.abs(existing.latitude - input.latitude) > 1e-6 ||
      Math.abs(existing.longitude - input.longitude) > 1e-6;

    await trx('installations')
      .where({ id: existing.id, user_id: userId })
      .update({
        name: input.name,
        latitude: input.latitude,
        longitude: input.longitude,
        capacity_kwp: input.capacityKwp,
        performance_ratio: input.performanceRatio,
        emission_factor: input.emissionFactor,
        updated_at: trx.fn.now(),
      });

    if (locationChanged) {
      await trx('weather_daily').where({ installation_id: existing.id }).delete();
      await trx('forecast_models').where({ installation_id: existing.id }).delete();
      await trx('forecasts').where({ installation_id: existing.id }).delete();
    }

    // Invalidate AI cache whenever installation configuration changes
    await trx('ai_cache').where({ user_id: userId }).delete();

    const updated = await trx<InstallationRow>('installations')
      .where({ id: existing.id, user_id: userId })
      .first();
    if (!updated) {
      throw new Error('Gagal memperbarui profil instalasi.');
    }

    return { installation: mapInstallation(updated), locationChanged };
  });
}
