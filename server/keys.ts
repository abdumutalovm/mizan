import type { Context } from 'hono';
import { timingSafeEqual, createHash } from 'node:crypto';

export interface Keys { fal?: string; anthropic?: string; eleven?: string }

const env = (k: string) => process.env[k]?.trim() || undefined;
export const isProd = () => process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
const accessCode = () => env('MIZAN_ACCESS_CODE');

/** Server kalitlari ochiq internetda himoyasiz qolmasligi uchun: production'da kirish kodi shart. */
export const serverLocked = () => isProd() && !accessCode() && Boolean(env('FAL_KEY') || env('ANTHROPIC_API_KEY') || env('ELEVENLABS_API_KEY'));
export const needsCode = () => Boolean(accessCode());

const digest = (s: string) => createHash('sha256').update(s).digest();
export function codeOk(c: Context): boolean {
  const code = accessCode();
  if (!code) return !serverLocked();
  return timingSafeEqual(digest(c.req.header('x-mizan-code') ?? ''), digest(code));
}

/** Foydalanuvchining o'z kaliti (brauzerdan) ustun; aks holda server kaliti, agar ruxsat bo'lsa. */
export function resolveKeys(c: Context): Keys {
  const allowed = codeOk(c);
  const pick = (header: string, name: string) => c.req.header(header)?.trim() || (allowed ? env(name) : undefined);
  return { fal: pick('x-mizan-fal', 'FAL_KEY'), anthropic: pick('x-mizan-anthropic', 'ANTHROPIC_API_KEY'), eleven: pick('x-mizan-eleven', 'ELEVENLABS_API_KEY') };
}

/** Oddiy xotiradagi cheklov: bitta manzildan daqiqasiga N ta qimmat so'rov. */
const hits = new Map<string, number[]>();
export function rateLimited(key: string, limit = 40, windowMs = 60_000): boolean {
  const now = Date.now();
  const list = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  list.push(now); hits.set(key, list);
  if (hits.size > 5000) hits.clear();
  return list.length > limit;
}
