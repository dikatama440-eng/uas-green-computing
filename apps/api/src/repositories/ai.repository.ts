import { db } from '../config/db.js';
import { getTodayIsoDate } from '../utils/date.js';

export interface AiRecommendationItem {
  title: string;
  reason: string;
  action: string;
}

export interface AiUsageRecord {
  date: string;
  requestCount: number;
  cacheHits: number;
  totalTokens: number;
}

export interface AiAggregateTotals {
  totalRequests: number;
  totalCacheHits: number;
  totalTokens: number;
}

interface AiCacheRow {
  id: number;
  user_id: number;
  hash: string;
  response: string | { recommendations: AiRecommendationItem[] };
  tokens: number;
  created_at: string;
}

interface AiUsageRow {
  id: number;
  user_id: number;
  date: string;
  request_count: number;
  cache_hits: number;
  total_tokens: number;
}

export async function findCachedRecommendations(
  userId: number,
  hash: string,
): Promise<{ recommendations: AiRecommendationItem[]; tokens: number } | null> {
  const row = await db<AiCacheRow>('ai_cache')
    .where({ user_id: userId, hash })
    .first();

  if (!row) return null;

  const parsed =
    typeof row.response === 'string'
      ? (JSON.parse(row.response) as { recommendations: AiRecommendationItem[] })
      : row.response;

  return {
    recommendations: parsed.recommendations,
    tokens: Number(row.tokens),
  };
}

export async function saveCachedRecommendations(input: {
  userId: number;
  hash: string;
  recommendations: AiRecommendationItem[];
  tokens: number;
}): Promise<void> {
  await db('ai_cache')
    .insert({
      user_id: input.userId,
      hash: input.hash,
      response: JSON.stringify({ recommendations: input.recommendations }),
      tokens: input.tokens,
    })
    .onConflict(['user_id', 'hash'])
    .merge(['response', 'tokens']);
}

export async function getTodayAiUsage(
  userId: number,
  date: string = getTodayIsoDate(),
): Promise<AiUsageRecord> {
  const row = await db<AiUsageRow>('ai_usage')
    .where({ user_id: userId, date })
    .first();

  return {
    date,
    requestCount: Number(row?.request_count ?? 0),
    cacheHits: Number(row?.cache_hits ?? 0),
    totalTokens: Number(row?.total_tokens ?? 0),
  };
}

export async function recordAiUsageIncrement(input: {
  userId: number;
  date?: string;
  requestDelta?: number;
  cacheHitDelta?: number;
  tokensDelta?: number;
}): Promise<AiUsageRecord> {
  const date = input.date ?? getTodayIsoDate();
  const reqDelta = input.requestDelta ?? 0;
  const hitDelta = input.cacheHitDelta ?? 0;
  const tokDelta = input.tokensDelta ?? 0;

  await db('ai_usage')
    .insert({
      user_id: input.userId,
      date,
      request_count: reqDelta,
      cache_hits: hitDelta,
      total_tokens: tokDelta,
    })
    .onConflict(['user_id', 'date'])
    .merge({
      request_count: db.raw('request_count + ?', [reqDelta]),
      cache_hits: db.raw('cache_hits + ?', [hitDelta]),
      total_tokens: db.raw('total_tokens + ?', [tokDelta]),
      updated_at: db.fn.now(),
    });

  return getTodayAiUsage(input.userId, date);
}

export async function getUserAiTotals(userId: number): Promise<AiAggregateTotals> {
  const row = await db('ai_usage')
    .where({ user_id: userId })
    .sum<{ reqs: string | number | null }>('request_count as reqs')
    .sum<{ hits: string | number | null }>('cache_hits as hits')
    .sum<{ tokens: string | number | null }>('total_tokens as tokens')
    .first();

  const agg = row as
    | {
        reqs?: string | number | null;
        hits?: string | number | null;
        tokens?: string | number | null;
      }
    | undefined;

  return {
    totalRequests: Number(agg?.reqs ?? 0),
    totalCacheHits: Number(agg?.hits ?? 0),
    totalTokens: Number(agg?.tokens ?? 0),
  };
}
