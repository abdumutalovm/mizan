import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { FalClient } from '@fal-ai/client';
import { ApiError } from '@fal-ai/client';
import { MODELS } from '../shared/models.ts';
import type { JobRequest } from '../shared/types.ts';
import { createApp, mediaAllowed } from '../server/app.ts';
import { buildPayload, buildTool, nearestAspect, PayloadError } from '../server/payloads.ts';

const U = (n: string) => `https://v3.fal.media/files/${n}`;
const full: JobRequest = { modelId: '', prompt: 'A woman in a red coat turns her head.', negative: 'text', duration: 6, aspect: '2.39:1', audio: true, clayVideo: U('clay.mp4'), poseVideo: U('pose.mp4'), depthVideo: U('depth.mp4'), firstFrame: U('a.png'), lastFrame: U('b.png'), refImages: [U('c1.png'), U('c2.png')], characters: [{ name: 'Zarina', images: [U('c1.png'), U('c2.png')] }], cameraPath: [{ time: 0, azimuth: 0, elevation: 0, distance: 1 }] };
const ENV = ['FAL_KEY', 'ANTHROPIC_API_KEY', 'ELEVENLABS_API_KEY', 'MIZAN_ACCESS_CODE', 'NODE_ENV', 'VERCEL'];
let saved: Record<string, string | undefined> = {};
beforeEach(() => { saved = Object.fromEntries(ENV.map((k) => [k, process.env[k]])); for (const k of ENV) delete process.env[k]; });
afterEach(() => { for (const k of ENV) if (saved[k] === undefined) delete process.env[k]; else process.env[k] = saved[k]; });

function fake(over: Partial<Record<'submit' | 'status' | 'result' | 'cancel', unknown>> = {}) {
  const submit = vi.fn(async () => ({ request_id: 'req-123456' })), status = vi.fn(async () => ({ status: 'COMPLETED' })), result = vi.fn(async () => ({ data: { video: { url: U('out.mp4'), content_type: 'video/mp4' }, seed: 42 } })), cancel = vi.fn(async () => undefined);
  const q = { submit, status, result, cancel, ...over } as Record<string, ReturnType<typeof vi.fn>>; const keys: string[] = [];
  return { q, keys, app: createApp({ fal: (k) => { keys.push(k); return { queue: q, storage: { upload: vi.fn(async () => U('up.mp4')) } } as unknown as FalClient; } }) };
}
const post = (app: ReturnType<typeof createApp>, path: string, body: unknown, h: Record<string, string> = {}) => app.request(`/api${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-mizan-fal': 'user-key', ...h }, body: JSON.stringify(body) });

describe('payload', () => {
  it('har bir model uchun so\'rov tuziladi', () => {
    for (const m of MODELS.filter((x) => x.kind !== 'local')) { const r = buildPayload({ ...full, modelId: m.id }); expect(r.endpoint, m.id).toBe(m.endpoint); expect(JSON.stringify(r.input), m.id).toContain('red coat'); }
  });
  it('majburiy signal bo\'lmasa aniq xato beradi', () => {
    const only: JobRequest = { modelId: '', prompt: 'x', duration: 5, aspect: '16:9', audio: false };
    for (const m of MODELS.filter((x) => x.requires?.length)) expect(() => buildPayload({ ...only, modelId: m.id }), m.id).toThrow(PayloadError);
    expect(() => buildPayload({ ...only, modelId: 'yoq' })).toThrow(PayloadError);
  });
  it('davomiylikni model chegarasiga soladi', () => { expect(buildPayload({ ...full, modelId: 'seedance-25', duration: 1.4 }).input.duration).toBe('4'); expect(buildPayload({ ...full, modelId: 'kling-4', duration: 90 }).input.duration).toBe(30); });
  it('havolalar tartibi promptdagi tartib bilan bir xil', () => { expect(buildPayload({ ...full, modelId: 'seedance-25' }).input.image_urls).toEqual([U('a.png'), U('b.png'), U('c1.png'), U('c2.png')]); expect(buildPayload({ ...full, modelId: 'seedance-25' }).input.video_urls).toEqual([U('clay.mp4'), U('pose.mp4'), U('depth.mp4')]); });
  it('eng yaqin nisbat', () => { const a = ['21:9', '16:9', '1:1', '9:16'] as const; expect(nearestAspect('2.39:1', a)).toBe('21:9'); expect(nearestAspect('1.85:1', a)).toBe('16:9'); expect(nearestAspect('9:16', a)).toBe('9:16'); });
  it('vositalar', () => { expect(buildTool({ tool: 'upscale', videoUrl: U('a.mp4') }).endpoint).toContain('topaz'); expect(() => buildTool({ tool: 'lipsync', videoUrl: U('a.mp4') })).toThrow(PayloadError); });
});

describe('server', () => {
  it('kalitsiz demo rejim', async () => { const { app } = fake(); const j = await (await app.request('/api/health')).json(); expect(j).toMatchObject({ ok: true, mode: 'demo', providers: { fal: false, anthropic: false, elevenlabs: false } }); const r = await post(app, '/jobs', { ...full, modelId: 'seedance-25' }, { 'x-mizan-fal': '' }); expect(r.status).toBe(401); });
  it('ish yuboradi, holatini o\'qiydi, natijani qaytaradi, bekor qiladi', async () => {
    const { app, q, keys } = fake(); const r = await post(app, '/jobs', { ...full, modelId: 'seedance-25' }); expect(r.status).toBe(200); const { id } = await r.json() as { id: string }; expect(q.submit!.mock.calls[0]![0]).toBe('bytedance/seedance-2.5/us/reference-to-video'); expect(keys[0]).toBe('user-key');
    const s = await (await app.request(`/api/jobs/${id}`, { headers: { 'x-mizan-fal': 'user-key' } })).json(); expect(s).toMatchObject({ state: 'done', url: U('out.mp4'), mime: 'video/mp4', seed: 42 });
    const d = await app.request(`/api/jobs/${id}`, { method: 'DELETE', headers: { 'x-mizan-fal': 'user-key' } }); expect(d.status).toBe(200); expect(q.cancel).toHaveBeenCalled();
  });
  it('soxta ish raqamini qabul qilmaydi', async () => { const { app, q } = fake(); for (const id of ['abc', Buffer.from(JSON.stringify(['evil/endpoint', 'req-123456'])).toString('base64url')]) expect((await app.request(`/api/jobs/${id}`, { headers: { 'x-mizan-fal': 'k' } })).status).toBe(404); expect(q.status).not.toHaveBeenCalled(); });
  it('noto\'g\'ri so\'rovni rad etadi', async () => { const { app, q } = fake(); expect((await post(app, '/jobs', { modelId: 'seedance-25' })).status).toBe(400); expect((await post(app, '/jobs', { ...full, modelId: 'seedance-25', clayVideo: 'http://127.0.0.1/a.mp4' })).status).toBe(400); expect((await post(app, '/jobs', { ...full, modelId: 'h3-3d', clayVideo: undefined })).status).toBe(400); expect(q.submit).not.toHaveBeenCalled(); });
  it('provayder xatolarini tushunarli qiladi', async () => { const boom = (status: number) => fake({ submit: vi.fn(async () => { throw new ApiError({ message: 'x', status, body: { detail: 'Exhausted balance' } } as never); }) }).app; for (const [a, b] of [[401, 401], [403, 402], [429, 429], [500, 502]] as const) { const r = await post(boom(a), '/jobs', { ...full, modelId: 'seedance-25' }, { 'x-forwarded-for': `9.9.9.${a % 250}` }); expect(r.status).toBe(b); expect((await r.json() as { error: string }).error.length).toBeGreaterThan(8); } });
  it('katta fayl uchun to\'g\'ridan-to\'g\'ri yuklash manzili beriladi', async () => {
    const seen: { url: string; auth: string }[] = []; const app = createApp({ fal: () => ({}) as FalClient, fetch: (async (url: string, i: RequestInit) => { seen.push({ url, auth: (i.headers as Record<string, string>).authorization! }); return Response.json({ upload_url: 'https://put.example/x', file_url: U('big.mp4') }); }) as unknown as typeof fetch });
    const r = await post(app, '/upload/init', { name: 'katta fayl.mp4', type: 'video/mp4' }); expect(await r.json()).toEqual({ put: 'https://put.example/x', url: U('big.mp4') }); expect(seen).toEqual([{ url: 'https://rest.fal.ai/storage/upload/initiate?storage_type=fal-cdn-v3', auth: 'Key user-key' }]);
    expect((await post(app, '/upload/init', { name: 'a', type: 'text/html' })).status).toBe(400); expect((await app.request('/api/upload/init', { method: 'POST', body: '{}' })).status).toBe(401);
  });
  it('yuklash: faqat media fayl', async () => { const { app } = fake(); const f = new FormData(); f.set('file', new File(['x'], 'a.mp4', { type: 'video/mp4' })); const r = await app.request('/api/upload', { method: 'POST', headers: { 'x-mizan-fal': 'k' }, body: f }); expect(await r.json()).toEqual({ url: U('up.mp4') }); const g = new FormData(); g.set('file', new File(['x'], 'a.html', { type: 'text/html' })); expect((await app.request('/api/upload', { method: 'POST', headers: { 'x-mizan-fal': 'k' }, body: g })).status).toBe(400); });
  it('media proksi faqat provayder manzillari uchun', async () => { for (const u of ['http://v3.fal.media/a', 'https://fal.media.evil.com/a', 'https://evilfal.media/a', 'https://127.0.0.1/a', 'https://fal.media:8443/a', 'file:///etc/passwd', '']) expect(mediaAllowed(u), u).toBe(false); expect(mediaAllowed(U('a.mp4'))).toBe(true); expect((await fake().app.request('/api/media?u=https://example.com/x')).status).toBe(400); });
  it('production: kirish kodi bo\'lmasa server kaliti ishlamaydi', async () => {
    process.env.NODE_ENV = 'production'; process.env.FAL_KEY = 'server-key'; const { app, keys } = fake(); const h = async (hd: Record<string, string> = {}) => (await app.request('/api/health', { headers: hd })).json() as Promise<{ mode: string; locked: boolean; needCode: boolean }>;
    expect(await h()).toMatchObject({ mode: 'demo', locked: true }); expect((await post(app, '/jobs', { ...full, modelId: 'seedance-25' }, { 'x-mizan-fal': '' })).status).toBe(401);
    process.env.MIZAN_ACCESS_CODE = 'kino2026'; expect(await h()).toMatchObject({ mode: 'demo', locked: false, needCode: true }); expect(await h({ 'x-mizan-code': 'xato' })).toMatchObject({ mode: 'demo' }); expect(await h({ 'x-mizan-code': 'kino2026' })).toMatchObject({ mode: 'live', needCode: false });
    expect((await post(app, '/jobs', { ...full, modelId: 'seedance-25' }, { 'x-mizan-fal': '', 'x-mizan-code': 'kino2026', 'x-forwarded-for': '8.8.8.8' })).status).toBe(200); expect(keys.at(-1)).toBe('server-key');
  });
  it('so\'rovlar soni cheklanadi', async () => { const { app } = fake(); let last = 200; for (let i = 0; i < 42; i++) last = (await post(app, '/jobs', { ...full, modelId: 'seedance-25' }, { 'x-forwarded-for': '7.7.7.7' })).status; expect(last).toBe(429); });
  it('Claude kaliti bo\'lmasa rejissyor yordamchisi 401', async () => { expect((await post(fake().app, '/director', { task: 'script', text: 'x' })).status).toBe(401); });
});
