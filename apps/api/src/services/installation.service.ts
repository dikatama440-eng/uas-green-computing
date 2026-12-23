import {
  findInstallationByUserId,
  upsertInstallationForUser,
  type Installation,
} from '../repositories/installation.repository.js';
import { AppError } from '../utils/response.js';

export async function getInstallationForUser(userId: number): Promise<Installation | null> {
  return findInstallationByUserId(userId);
}

export async function requireInstallationForUser(userId: number): Promise<Installation> {
  const installation = await findInstallationByUserId(userId);
  if (!installation) {
    throw new AppError(
      400,
      'INSTALLATION_NOT_CONFIGURED',
      'Profil instalasi panel surya belum diisi. Silakan lengkapi di menu Pengaturan.',
    );
  }
  return installation;
}

export async function saveInstallationForUser(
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
  return upsertInstallationForUser(userId, input);
}
