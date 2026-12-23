import type { Request, Response } from 'express';
import { z } from 'zod';
import { getTodayAiUsage } from '../repositories/ai.repository.js';
import {
  AI_DAILY_QUOTA,
  generateRecommendationsForUser,
  runEnergyChatForUser,
} from '../services/ai.service.js';
import { sendOk } from '../utils/response.js';

const chatBodySchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z
          .string({ error: 'Pesan tidak boleh kosong.' })
          .trim()
          .min(1, 'Pesan tidak boleh kosong.')
          .max(500, 'Pesan maksimal 500 karakter.'),
      }),
    )
    .min(1, 'Minimal satu pesan diperlukan.')
    .refine(
      (items) => items[items.length - 1]?.role === 'user',
      'Pesan terakhir harus berasal dari pengguna.',
    ),
});

export async function getAiQuotaStatus(req: Request, res: Response): Promise<void> {
  const usage = await getTodayAiUsage(req.authUser!.id);
  sendOk(
    res,
    {
      usedToday: usage.requestCount,
      limitDaily: AI_DAILY_QUOTA,
      remainingToday: Math.max(0, AI_DAILY_QUOTA - usage.requestCount),
      cacheHitsToday: usage.cacheHits,
      tokensToday: usage.totalTokens,
    },
    200,
  );
}

export async function postRecommendations(
  req: Request,
  res: Response,
): Promise<void> {
  const result = await generateRecommendationsForUser(req.authUser!.id);
  sendOk(res, result, 200);
}

export async function postChat(req: Request, res: Response): Promise<void> {
  const body = chatBodySchema.parse(req.body);
  const result = await runEnergyChatForUser(req.authUser!.id, body.messages);
  sendOk(res, result, 200);
}
