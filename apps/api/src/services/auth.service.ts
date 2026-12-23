import argon2 from 'argon2';
import jwt from 'jsonwebtoken';
import { env } from '../config/env.js';
import {
  createUser,
  findUserByEmail,
  findUserById,
  toSafeUser,
  type SafeUser,
} from '../repositories/user.repository.js';
import { AppError } from '../utils/response.js';

export const SESSION_COOKIE_NAME = 'solarsmart_session';
export const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

// Precomputed valid argon2id hash so failed login checks with unknown emails take comparable time.
let dummyHashPromise: Promise<string> | null = null;
function getDummyHash(): Promise<string> {
  if (!dummyHashPromise) {
    dummyHashPromise = argon2.hash('solarsmart-dummy-timing-guard', {
      type: argon2.argon2id,
    });
  }
  return dummyHashPromise;
}

export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, {
    type: argon2.argon2id,
  });
}

export function signSessionToken(userId: number): string {
  return jwt.sign({ sub: String(userId) }, env.JWT_SECRET, {
    algorithm: 'HS256',
    expiresIn: '1d',
  });
}

export function verifySessionToken(token: string): number | null {
  try {
    const payload = jwt.verify(token, env.JWT_SECRET, {
      algorithms: ['HS256'],
    });
    if (typeof payload !== 'object' || payload === null || !payload.sub) {
      return null;
    }
    const userId = Number(payload.sub);
    if (!Number.isInteger(userId) || userId <= 0) {
      return null;
    }
    return userId;
  } catch {
    return null;
  }
}

export async function registerUser(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ user: SafeUser; token: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await findUserByEmail(normalizedEmail);
  if (existing) {
    throw new AppError(409, 'EMAIL_TAKEN', 'Email sudah terdaftar.');
  }

  const passwordHash = await hashPassword(input.password);

  try {
    const user = await createUser({
      name: input.name.trim(),
      email: normalizedEmail,
      passwordHash,
    });
    const token = signSessionToken(user.id);
    return { user, token };
  } catch (err) {
    if (
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      (err as { code?: unknown }).code === 'ER_DUP_ENTRY'
    ) {
      throw new AppError(409, 'EMAIL_TAKEN', 'Email sudah terdaftar.');
    }
    throw err;
  }
}

export async function loginUser(input: {
  email: string;
  password: string;
}): Promise<{ user: SafeUser; token: string }> {
  const normalizedEmail = input.email.trim().toLowerCase();
  const existing = await findUserByEmail(normalizedEmail);

  if (!existing) {
    const dummy = await getDummyHash();
    await argon2.verify(dummy, input.password).catch(() => false);
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah.');
  }

  const valid = await argon2.verify(existing.password_hash, input.password);
  if (!valid) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Email atau kata sandi salah.');
  }

  const user = toSafeUser(existing);
  const token = signSessionToken(user.id);
  return { user, token };
}

export async function getAuthenticatedUser(userId: number): Promise<SafeUser | null> {
  const row = await findUserById(userId);
  return row ? toSafeUser(row) : null;
}
