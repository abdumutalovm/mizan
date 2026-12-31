import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { createFalClient, ApiError, type FalClient } from '@fal-ai/client';
import { ElevenLabsClient } from '@elevenlabs/elevenlabs-js';
import { z } from 'zod';
import type { HealthInfo, JobRequest, JobStatus } from '../shared/types.ts';
import { MODELS } from '../shared/models.ts';
import { buildPayload, buildTool, PayloadError, TOOL_ENDPOINTS, type ToolRequest } from './payloads.ts';
import { codeOk, needsCode, rateLimited, resolveKeys, serverLocked } from './keys.ts';
import { explainAnthropic, LLM_MODEL, runDirector } from './director.ts';

export interface Deps { fal: (key: string) => FalClient; fetch?: typeof fetch }
const defaultDeps: Deps = { fal: (key) => createFalClient({ credentials: key, suppressLocalCredentialsWarning: true }) };

const ENDPOINTS = new Set([...MODELS.filter((m) => m.endpoint).map((m) => m.endpoint), ...TOOL_ENDPOINTS]);
const encodeId = (endpoint: string, requestId: string) => Buffer.from(JSON.stringify([endpoint, requestId])).toString('base64url');
function decodeId(id: string): [string, string] | null {
  try {
    const v: unknown = JSON.parse(Buffer.from(id, 'base64url').toString());
    if (Array.isArray(v) && typeof v[0] === 'string' && typeof v[1] === 'string' && ENDPOINTS.has(v[0]) && /^[\w-]{6,80}$/.test(v[1])) return [v[0], v[1]];
  } catch { /* noto'g'ri id */ }
  return null;
}

const url = z.string().url().startsWith('https://');
const JobBody = z.object({
  modelId: z.string(), prompt: z.string().min(1).max(12000), negative: z.string().max(4000).optional(), duration: z.number().min(0).max(60),
  aspect: z.enum(['2.39:1', '1.85:1', '16:9', '4:3', '1:1', '4:5', '9:16']), resolution: z.string().max(12).optional(), seed: z.number().int().nullish(), audio: z.boolean(),
  clayVideo: url.optional(), poseVideo: url.optional(), depthVideo: url.optional(), firstFrame: url.optional(), lastFrame: url.optional(), middleFrames: z.array(url).max(8).optional(),
  refImages: z.array(url).max(30).optional(), refAudio: z.array(url).max(10).optional(), sourceVideo: url.optional(),
  cameraPath: z.array(z.object({ time: z.number(), azimuth: z.number(), elevation: z.number(), distance: z.number() })).max(24).optional(),
  characters: z.array(z.object({ name: z.string(), images: z.array(url).max(6) })).max(8).optional(),
});

/** Natija fayllari faqat provayder CDN'laridan olinadi (SSRF'dan himoya). */
const MEDIA_HOSTS = [/(^|\.)fal\.media$/, /(^|\.)fal\.run$/, /(^|\.)fal\.ai$/];
export const mediaAllowed = (raw: string) => {
  try { const u = new URL(raw); return u.protocol === 'https:' && !u.port && MEDIA_HOSTS.some((re) => re.test(u.hostname)); } catch { return false; }
};

function pickMedia(data: unknown): { url: string; mime: string; seed: number | null } | null {
  const d = data as Record<string, { url?: string; content_type?: string } | { url?: string; content_type?: string }[] | number | undefined>;
  const one = (v: unknown) => (Array.isArray(v) ? v[0] : v) as { url?: string; content_type?: string } | undefined;
  for (const [k, mime] of [['video', 'video/mp4'], ['images', 'image/png'], ['image', 'image/png'], ['audio', 'audio/mpeg']] as const) {
    const f = one(d?.[k]);
    if (f?.url) return { url: f.url, mime: f.content_type || mime, seed: typeof d.seed === 'number' ? d.seed : null };
  }
  return null;
}

function falMessage(e: unknown): { status: 400 | 401 | 402 | 429 | 502; message: string } {
  if (e instanceof PayloadError) return { status: 400, message: e.message };
  if (e instanceof ApiError) {
    const body = typeof e.body === 'object' && e.body ? JSON.stringify((e.body as { detail?: unknown }).detail ?? e.body).slice(0, 400) : '';
    if (e.status === 401) return { status: 401, message: "fal kaliti noto'g'ri. Sozlamalardan tekshiring." };
    if (e.status === 403) return { status: 402, message: `fal ruxsat bermadi (balans yoki model cheklovi). ${body}` };
    if (e.status === 429) return { status: 429, message: "fal limiti to'ldi. Birozdan keyin urinib ko'ring." };
    return { status: 502, message: `fal xatosi ${e.status}: ${body || e.message}` };
  }
  return { status: 502, message: e instanceof Error ? e.message : String(e) };
}

export function createApp(deps: Deps = defaultDeps) {
  const app = new Hono().basePath('/api');
  const ip = (c: Context) => c.req.header('x-forwarded-for')?.split(',')[0]?.trim() || 'local';
  const fail = (c: Context, status: 400 | 401 | 402 | 404 | 413 | 422 | 429 | 502, message: string) => c.json({ error: message }, status);
  const noKey = (c: Context, name: string) => fail(c, 401, serverLocked()
    ? "Server kalitlari bor, lekin MIZAN_ACCESS_CODE o'rnatilmagan. Himoyasiz ishlatilmaydi."
    : `${name} kaliti yo'q. Sozlamalarga kalit kiriting yoki .env fayliga yozing.`);

  app.onError((e, c) => { console.error('[mizan]', e); return c.json({ error: 'Serverda kutilmagan xato' }, 500); });

  app.get('/health', (c) => {
    const k = resolveKeys(c); const providers = { fal: Boolean(k.fal), anthropic: Boolean(k.anthropic), elevenlabs: Boolean(k.eleven || k.fal) };
    return c.json({ ok: true, mode: providers.fal ? 'live' : 'demo', providers, locked: serverLocked(), needCode: needsCode() && !codeOk(c), llmModel: LLM_MODEL } satisfies HealthInfo);
  });

  app.post('/upload', bodyLimit({ maxSize: 60 * 1024 * 1024, onError: (c) => c.json({ error: 'Fayl 60 MB dan katta' }, 413) }), async (c) => {
    const key = resolveKeys(c).fal; if (!key) return noKey(c, 'fal');
    if (rateLimited(`up:${ip(c)}`, 90)) return fail(c, 429, "Juda ko'p so'rov");
    const file = (await c.req.formData()).get('file');
    if (!(file instanceof File)) return fail(c, 400, 'Fayl topilmadi');
    if (!/^(image|video|audio)\//.test(file.type)) return fail(c, 400, 'Faqat rasm, video yoki audio');
    try { return c.json({ url: await deps.fal(key).storage.upload(file, { lifecycle: { expiresIn: '7d' } }) }); }
    catch (e) { const m = falMessage(e); return fail(c, m.status, m.message); }
  });

  /** Katta fayl uchun: brauzer uni to'g'ridan-to'g'ri fal omboriga yuklaydi. Vercel funksiyasi 4,5 MB dan katta so'rovni qabul qilmaydi. */
  app.post('/upload/init', async (c) => {
    const key = resolveKeys(c).fal; if (!key) return noKey(c, 'fal');
    if (rateLimited(`up:${ip(c)}`, 90)) return fail(c, 429, "Juda ko'p so'rov");
    const b = (await c.req.json().catch(() => null)) as { name?: unknown; type?: unknown } | null; const type = String(b?.type ?? ''), name = String(b?.name ?? 'file').replace(/[^\w.-]+/g, '-').slice(-80);
    if (!/^(image|video|audio)\/[\w.+-]+$/.test(type)) return fail(c, 400, 'Faqat rasm, video yoki audio');
    const r = await (deps.fetch ?? fetch)('https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3', { method: 'POST', headers: { authorization: `Key ${key}`, 'content-type': 'application/json', 'x-fal-object-lifecycle': JSON.stringify({ expiration_duration_seconds: 604800 }) }, body: JSON.stringify({ content_type: type, file_name: name }) }).catch(() => null);
    if (!r?.ok) return fail(c, r?.status === 401 ? 401 : 502, r?.status === 401 ? "fal kaliti noto'g'ri. Sozlamalardan tekshiring." : 'fal ombori javob bermadi');
    const d = (await r.json()) as { upload_url?: string; file_url?: string }; if (!d.upload_url?.startsWith('https://') || !d.file_url?.startsWith('https://')) return fail(c, 502, 'fal ombori kutilmagan javob berdi');
    return c.json({ put: d.upload_url, url: d.file_url });
  });

  app.post('/jobs', async (c) => {
    const key = resolveKeys(c).fal; if (!key) return noKey(c, 'fal');
    if (rateLimited(`job:${ip(c)}`)) return fail(c, 429, "Juda ko'p so'rov. Bir daqiqa kuting.");
    const parsed = JobBody.safeParse(await c.req.json().catch(() => null));
    if (!parsed.success) return fail(c, 400, `So'rov noto'g'ri: ${parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join('; ')}`);
    try {
      const { endpoint, input } = buildPayload(parsed.data as JobRequest);
      const q = await deps.fal(key).queue.submit(endpoint, { input });
      return c.json({ id: encodeId(endpoint, q.request_id), state: 'queued' } satisfies JobStatus);
    } catch (e) { const m = falMessage(e); return fail(c, m.status, m.message); }
  });

  app.post('/tools', async (c) => {
    const key = resolveKeys(c).fal; if (!key) return noKey(c, 'fal');
    if (rateLimited(`job:${ip(c)}`)) return fail(c, 429, "Juda ko'p so'rov");
    const body = z.object({ tool: z.enum(['upscale', 'lipsync', 'foley']), videoUrl: url, audioUrl: url.optional(), prompt: z.string().max(2000).optional(), duration: z.number().min(1).max(30).optional() }).safeParse(await c.req.json().catch(() => null));
    if (!body.success) return fail(c, 400, "So'rov noto'g'ri");
    try {
      const { endpoint, input } = buildTool(body.data as ToolRequest);
      const q = await deps.fal(key).queue.submit(endpoint, { input });
      return c.json({ id: encodeId(endpoint, q.request_id), state: 'queued' } satisfies JobStatus);
    } catch (e) { const m = falMessage(e); return fail(c, m.status, m.message); }
  });

  app.get('/jobs/:id', async (c) => {
    const key = resolveKeys(c).fal; if (!key) return noKey(c, 'fal');
    const ref = decodeId(c.req.param('id')); if (!ref) return fail(c, 404, 'Bunday ish topilmadi');
    const [endpoint, requestId] = ref; const id = c.req.param('id'); const fal = deps.fal(key);
    try {
      const s = await fal.queue.status(endpoint, { requestId, logs: true });
      if (s.status === 'IN_QUEUE') return c.json({ id, state: 'queued', position: s.queue_position } satisfies JobStatus);
      if (s.status === 'IN_PROGRESS') return c.json({ id, state: 'running', logs: (s.logs ?? []).slice(-3).map((l) => l.message) } satisfies JobStatus);
      const r = await fal.queue.result(endpoint, { requestId });
      const media = pickMedia(r.data);
      if (!media) return c.json({ id, state: 'error', error: 'Model fayl qaytarmadi' } satisfies JobStatus);
      return c.json({ id, state: 'done', ...media } satisfies JobStatus);
    } catch (e) {
      const m = falMessage(e);
      if (m.status === 429 || (e instanceof TypeError)) return fail(c, m.status, m.message);
      return c.json({ id, state: 'error', error: m.message } satisfies JobStatus);
    }
  });

  app.delete('/jobs/:id', async (c) => {
    const key = resolveKeys(c).fal; if (!key) return noKey(c, 'fal');
    const ref = decodeId(c.req.param('id')); if (!ref) return fail(c, 404, 'Bunday ish topilmadi');
    try { await deps.fal(key).queue.cancel(ref[0], { requestId: ref[1] }); } catch { /* allaqachon tugagan */ }
    return c.json({ ok: true });
  });

  /** Natijani canvas'da ishlatish uchun bir xil manzildan uzatadi (CORS). */
  app.get('/media', async (c) => {
    const u = c.req.query('u') ?? '';
    if (!mediaAllowed(u)) return fail(c, 400, 'Bu manzilga ruxsat yo\'q');
    const r = await fetch(u, { redirect: 'error' }).catch(() => null);
    if (!r?.ok || !r.body) return fail(c, 502, "Faylni yuklab bo'lmadi");
    return new Response(r.body, { headers: { 'content-type': r.headers.get('content-type') ?? 'application/octet-stream', 'cache-control': 'private, max-age=3600', 'x-content-type-options': 'nosniff', 'content-security-policy': 'sandbox' } });
  });

  app.get('/voices', async (c) => {
    const key = resolveKeys(c).eleven;
    if (!key) return c.json({ voices: DEFAULT_VOICES });
    try {
      const r = await new ElevenLabsClient({ apiKey: key }).voices.search({ pageSize: 60 });
      return c.json({ voices: r.voices.map((v) => ({ id: v.voiceId, name: v.name ?? v.voiceId, note: Object.values(v.labels ?? {}).slice(0, 3).join(', ') })) });
    } catch { return c.json({ voices: DEFAULT_VOICES }); }
  });

  app.post('/audio', async (c) => {
    const k = resolveKeys(c); if (!k.eleven && !k.fal) return noKey(c, 'ElevenLabs yoki fal');
    if (rateLimited(`au:${ip(c)}`)) return fail(c, 429, "Juda ko'p so'rov");
    const body = z.object({ kind: z.enum(['tts', 'sfx', 'music']), text: z.string().min(1).max(4000), voiceId: z.string().max(80).optional(), seconds: z.number().min(0.5).max(300).optional(), loop: z.boolean().optional() })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return fail(c, 400, "So'rov noto'g'ri");
    const b = body.data;
    try {
      if (k.eleven) {
        const el = new ElevenLabsClient({ apiKey: k.eleven });
        const stream = b.kind === 'tts' ? await el.textToSpeech.convert(b.voiceId || DEFAULT_VOICES[0]!.id, { text: b.text, modelId: process.env.MIZAN_TTS_MODEL || 'eleven_v3', outputFormat: 'mp3_44100_128' })
          : b.kind === 'sfx' ? await el.textToSoundEffects.convert({ text: b.text, durationSeconds: Math.min(b.seconds ?? 5, 30), loop: b.loop, promptInfluence: 0.4 })
            : await el.music.compose({ prompt: b.text, musicLengthMs: Math.round((b.seconds ?? 30) * 1000) });
        return new Response(stream, { headers: { 'content-type': 'audio/mpeg' } });
      }
      const fal = deps.fal(k.fal!);
      const r = b.kind === 'tts' ? await fal.subscribe('elevenlabs/tts/eleven-v4', { input: { text: b.text, voice: b.voiceId || 'Rachel' } })
        : b.kind === 'sfx' ? await fal.subscribe('elevenlabs/sound-effects/v3', { input: { text: b.text, duration_seconds: Math.min(b.seconds ?? 5, 30), loop: b.loop } })
          : await fal.subscribe('elevenlabs/music/v2.5', { input: { prompt: b.text, music_length_ms: Math.round((b.seconds ?? 30) * 1000), force_instrumental: true } });
      const m = pickMedia(r.data); if (!m || !mediaAllowed(m.url)) return fail(c, 502, 'Audio qaytmadi');
      const f = await fetch(m.url); return new Response(f.body, { headers: { 'content-type': m.mime } });
    } catch (e) { const m = falMessage(e); return fail(c, m.status, m.message); }
  });

  app.post('/director', bodyLimit({ maxSize: 12 * 1024 * 1024 }), async (c) => {
    const key = resolveKeys(c).anthropic; if (!key) return noKey(c, 'Anthropic');
    if (rateLimited(`llm:${ip(c)}`, 20)) return fail(c, 429, "Juda ko'p so'rov");
    const body = z.object({ task: z.enum(['script', 'breakdown', 'shots', 'polish', 'review']), text: z.string().min(1).max(200_000), images: z.array(z.object({ mime: z.enum(['image/jpeg', 'image/png', 'image/webp']), data: z.string() })).max(4).optional() })
      .safeParse(await c.req.json().catch(() => null));
    if (!body.success) return fail(c, 400, "So'rov noto'g'ri");
    try { return c.json(await runDirector(key, body.data) as object); }
    catch (e) { const m = explainAnthropic(e); return fail(c, m.status, m.message); }
  });

  return app;
}

/** ElevenLabs umumiy ovozlari. ElevenLabs kaliti bo'lsa, hisobdagi haqiqiy ro'yxat ko'rsatiladi. */
export const DEFAULT_VOICES = [
  { id: 'Rachel', name: 'Rachel', note: 'ayol, sokin' }, { id: 'Aria', name: 'Aria', note: 'ayol, ifodali' }, { id: 'Sarah', name: 'Sarah', note: 'ayol, yumshoq' }, { id: 'Charlotte', name: 'Charlotte', note: 'ayol, past' },
  { id: 'George', name: 'George', note: 'erkak, iliq' }, { id: 'Brian', name: 'Brian', note: 'erkak, chuqur' }, { id: 'Daniel', name: 'Daniel', note: 'erkak, aniq' }, { id: 'Callum', name: 'Callum', note: 'erkak, bo\'g\'iq' },
];
