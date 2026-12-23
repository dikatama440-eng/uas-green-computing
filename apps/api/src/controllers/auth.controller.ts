import type { CookieOptions, Request, Response } from 'express';
import { z } from 'zod';
import { env } from '../config/env.js';
import {
  loginUser,
  registerUser,
  SESSION_COOKIE_NAME,
  SESSION_TTL_MS,
} from '../services/auth.service.js';
import { getInstallationForUser } from '../services/installation.service.js';
import { sendOk } from '../utils/response.js';

const registerSchema = z.object({
  name: z
    .string({ error: 'Nama wajib diisi.' })
    .trim()
    .min(2, 'Nama minimal 2 karakter.')
    .max(120, 'Nama maksimal 120 karakter.'),
  email: z
    .email({ error: 'Format email tidak valid.' })
    .trim()
    .max(255, 'Email maksimal 255 karakter.'),
  password: z
    .string({ error: 'Kata sandi wajib diisi.' })
    .min(8, 'Kata sandi minimal 8 karakter.')
    .max(128, 'Kata sandi maksimal 128 karakter.'),
});

const loginSchema = z.object({
  email: z.email({ error: 'Format email tidak valid.' }).trim(),
  password: z
    .string({ error: 'Kata sandi wajib diisi.' })
    .min(1, 'Kata sandi wajib diisi.')
    .max(128, 'Kata sandi maksimal 128 karakter.'),
});

function sessionCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  };
}

function clearCookieOptions(): CookieOptions {
  return {
    httpOnly: true,
    secure: env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
  };
}

export async function register(req: Request, res: Response): Promise<void> {
  const input = registerSchema.parse(req.body);
  const { user, token } = await registerUser(input);

  res.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions());
  sendOk(res, { user }, 201);
}

export async function login(req: Request, res: Response): Promise<void> {
  const input = loginSchema.parse(req.body);
  const { user, token } = await loginUser(input);

  res.cookie(SESSION_COOKIE_NAME, token, sessionCookieOptions());
  sendOk(res, { user }, 200);
}

export async function logout(_req: Request, res: Response): Promise<void> {
  res.clearCookie(SESSION_COOKIE_NAME, clearCookieOptions());
  sendOk(res, { loggedOut: true }, 200);
}

export async function me(req: Request, res: Response): Promise<void> {
  const user = req.authUser!;
  const installation = await getInstallationForUser(user.id);
  sendOk(res, { user, installation }, 200);
}
