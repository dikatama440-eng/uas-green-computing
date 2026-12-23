import { db } from '../config/db.js';

export interface UserRow {
  id: number;
  name: string;
  email: string;
  password_hash: string;
  is_demo: number | boolean;
  created_at: string;
}

export interface SafeUser {
  id: number;
  name: string;
  email: string;
  isDemo: boolean;
  createdAt: string;
}

export function toSafeUser(row: UserRow): SafeUser {
  return {
    id: Number(row.id),
    name: row.name,
    email: row.email,
    isDemo: Boolean(row.is_demo),
    createdAt: String(row.created_at),
  };
}

export async function findUserByEmail(email: string): Promise<UserRow | null> {
  const row = await db<UserRow>('users').where({ email }).first();
  return row ?? null;
}

export async function findUserById(id: number): Promise<UserRow | null> {
  const row = await db<UserRow>('users').where({ id }).first();
  return row ?? null;
}

export async function createUser(input: {
  name: string;
  email: string;
  passwordHash: string;
  isDemo?: boolean;
}): Promise<SafeUser> {
  const [insertedId] = await db('users').insert({
    name: input.name,
    email: input.email,
    password_hash: input.passwordHash,
    is_demo: input.isDemo ?? false,
  });

  const user = await findUserById(Number(insertedId));
  if (!user) {
    throw new Error('Gagal membaca pengguna setelah registrasi.');
  }
  return toSafeUser(user);
}
