import type { ControlFlags } from './types.ts';

/**
 * Model registri. Yangi model qo'shish uchun shu ro'yxatga bitta yozuv va
 * server/payloads.ts ichiga bitta funksiya qo'shish kifoya.
 *
 * `schema: 'sdk'`     : maydon nomlari @fal-ai/client 1.11 rasmiy tiplari bilan kompilyatsiyada tekshirilgan.
 * `schema: 'preview'` : endpoint mavjud, lekin sxemasi SDK'ga hali kirmagan; oldingi versiya sxemasi ishlatiladi.
 * Narxlar taxminiy (USD, 1 soniya yoki 1 rasm uchun, 2026-12 holatiga). Aniq narx uchun provayder sahifasiga qarang.
 */
export type ModelKind = 'video' | 'image' | 'local';
export type Dialect = 'seedance' | 'kling' | 'minimax' | 'spatial' | 'ltx' | 'vace' | 'flux' | 'image' | 'local';

export interface ModelInfo {
  id: string; name: string; maker: string; kind: ModelKind; endpoint: string; dialect: Dialect; schema: 'sdk' | 'preview' | 'local';
  accepts: Partial<Record<keyof ControlFlags, boolean>>;
  /** Boshqaruv signali bo'lmasa so'rov yuborib bo'lmaydigan model */
  requires?: (keyof ControlFlags)[];
  durations: [number, number]; resolutions: string[]; defaultResolution: string; maxRefs: number; price: number; priceUnit: 's' | 'img';
  best: { uz: string; en: string }; tier: 'control' | 'quality' | 'fast' | 'free';
}

export const MODELS: ModelInfo[] = [
  {
    id: 'local-previz', name: 'Mizan Render', maker: 'Brauzer', kind: 'local', endpoint: '', dialect: 'local', schema: 'local',
    accepts: {}, durations: [0.5, 60], resolutions: ['720p', '1080p'], defaultResolution: '720p', maxRefs: 0, price: 0, priceUnit: 's', tier: 'free',
    best: { uz: "Bepul. Sahnani shu brauzerda nur, tuman va fokus bilan render qiladi. API kalitsiz butun filmni yig'ish uchun.", en: 'Free. Renders the stage in this browser with light, haze and focus. Assemble a whole film without any API key.' },
  },
  {
    id: 'h3-3d', name: 'MiniMax H3 Max 3D-to-Video', maker: 'MiniMax', kind: 'video', endpoint: 'minimax/h3-max/3d-to-video', dialect: 'spatial', schema: 'sdk',
    accepts: { clay: true, refs: true }, requires: ['clay'], durations: [2, 15], resolutions: ['480P', '768P', '1080P'], defaultResolution: '768P', maxRefs: 9, price: 0.08, priceUnit: 's', tier: 'control',
    best: { uz: "Previz uchun maxsus: 3D loy renderni qabul qiladi, kamera, traektoriya va obyektlar sonini aynan saqlaydi.", en: 'Built for previz: takes the 3D clay render and keeps camera, trajectories and object count exactly.' },
  },
  {
    id: 'seedance-25', name: 'Seedance 2.5', maker: 'ByteDance', kind: 'video', endpoint: 'bytedance/seedance-2.5/us/reference-to-video', dialect: 'seedance', schema: 'sdk',
    accepts: { clay: true, pose: true, depth: true, firstFrame: true, lastFrame: true, refs: true, audio: true }, durations: [4, 30], resolutions: ['480p', '720p', '1080p'], defaultResolution: '720p', maxRefs: 12, price: 0.23, priceUnit: 's', tier: 'quality',
    best: { uz: "Eng moslashuvchan: previz video, obraz rasmlari va ovozni birga qabul qiladi. Aktyor o'yini kuchli.", en: 'Most flexible: previz video, cast images and audio together. Strong performance.' },
  },
  {
    id: 'seedance-26', name: 'Seedance 2.6', maker: 'ByteDance', kind: 'video', endpoint: 'bytedance/seedance-2.6/reference-to-video', dialect: 'seedance', schema: 'preview',
    accepts: { clay: true, pose: true, depth: true, firstFrame: true, lastFrame: true, refs: true, audio: true }, durations: [4, 30], resolutions: ['720p', '1080p', '4k'], defaultResolution: '720p', maxRefs: 12, price: 0.25, priceUnit: 's', tier: 'quality',
    best: { uz: 'Eng yangi Seedance, 4K gacha. 2.5 bilan bir xil boshqaruv.', en: 'Newest Seedance, up to 4K. Same controls as 2.5.' },
  },
  {
    id: 'kling-4', name: 'Kling 4.0', maker: 'Kuaishou', kind: 'video', endpoint: 'kling/v4/reference-to-video', dialect: 'kling', schema: 'sdk',
    accepts: { clay: true, pose: true, depth: true, firstFrame: true, lastFrame: true, refs: true, audio: false }, durations: [3, 30], resolutions: ['720p', '1080p'], defaultResolution: '1080p', maxRefs: 7, price: 0.24, priceUnit: 's', tier: 'quality',
    best: { uz: "Obraz izchilligi: har bir personaj alohida Element bo'lib bog'lanadi, oraliq kadrlar ham beriladi.", en: 'Character consistency: every cast member is bound as an Element, with middle keyframes.' },
  },
  {
    id: 'kling-45', name: 'Kling 4.5 Preview', maker: 'Kuaishou', kind: 'video', endpoint: 'kling/v4.5-preview/image-to-video', dialect: 'kling', schema: 'preview',
    accepts: { firstFrame: true, lastFrame: true }, requires: ['firstFrame'], durations: [3, 45], resolutions: ['480p', '1080p'], defaultResolution: '1080p', maxRefs: 0, price: 0.25, priceUnit: 's', tier: 'quality',
    best: { uz: "45 soniyagacha uzluksiz plan, birinchi va oxirgi kadr bo'yicha.", en: 'Continuous takes up to 45 seconds from first and last frame.' },
  },
  {
    id: 'ltx-real', name: 'LTX 2.3 Render-to-Real', maker: 'Lightricks', kind: 'video', endpoint: 'fal-ai/ltx-2.3-quality/render-to-real', dialect: 'ltx', schema: 'sdk',
    accepts: { clay: true, firstFrame: true }, requires: ['clay'], durations: [1, 15], resolutions: ['480p', '720p'], defaultResolution: '720p', maxRefs: 0, price: 0.06, priceUnit: 's', tier: 'control',
    best: { uz: "Kamera, joylashuv va vaqtni o'zgartirmasdan loy renderni fotorealga aylantiradi. Tasdiqlangan birinchi kadr bilan eng yaxshi.", en: 'Turns the clay render photoreal without touching camera, layout or timing. Best with an approved first frame.' },
  },
  {
    id: 'vace-pose', name: 'Wan VACE Pose', maker: 'Alibaba', kind: 'video', endpoint: 'fal-ai/wan-vace-14b/pose', dialect: 'vace', schema: 'sdk',
    accepts: { pose: true, firstFrame: true, lastFrame: true, refs: true }, requires: ['pose'], durations: [3, 10], resolutions: ['480p', '580p', '720p'], defaultResolution: '720p', maxRefs: 3, price: 0.08, priceUnit: 's', tier: 'control',
    best: { uz: "Skeletni bo'g'inma-bo'g'in kuzatadi. Raqs, jang va aniq harakat uchun.", en: 'Follows the skeleton joint by joint. For dance, fights and precise movement.' },
  },
  {
    id: 'vace-depth', name: 'Wan VACE Depth', maker: 'Alibaba', kind: 'video', endpoint: 'fal-ai/wan-vace-14b/depth', dialect: 'vace', schema: 'sdk',
    accepts: { depth: true, firstFrame: true, lastFrame: true, refs: true }, requires: ['depth'], durations: [3, 10], resolutions: ['480p', '580p', '720p'], defaultResolution: '720p', maxRefs: 3, price: 0.08, priceUnit: 's', tier: 'control',
    best: { uz: "Chuqurlik xaritasi bo'yicha: dekor va kompozitsiya joyida qoladi.", en: 'Driven by the depth map: set and composition stay put.' },
  },
  {
    id: 'kling-motion', name: 'Kling 3.0 Motion Control', maker: 'Kuaishou', kind: 'video', endpoint: 'fal-ai/kling-video/v3/pro/motion-control', dialect: 'kling', schema: 'sdk',
    accepts: { clay: true, firstFrame: true }, requires: ['clay', 'firstFrame'], durations: [3, 30], resolutions: ['1080p'], defaultResolution: '1080p', maxRefs: 0, price: 0.17, priceUnit: 's', tier: 'control',
    best: { uz: "Harakatni previzdan oladi, tashqi ko'rinishni birinchi kadrdan.", en: 'Takes motion from the previz and appearance from the first frame.' },
  },
  {
    id: 'h3-ref', name: 'MiniMax H3', maker: 'MiniMax', kind: 'video', endpoint: 'minimax/h3/reference-to-video', dialect: 'minimax', schema: 'sdk',
    accepts: { clay: true, pose: true, depth: true, refs: true, audio: true }, durations: [2, 15], resolutions: ['480P', '768P', '2K', '4K'], defaultResolution: '768P', maxRefs: 9, price: 0.08, priceUnit: 's', tier: 'fast',
    best: { uz: "Arzon va tez sinov dubllari. Ko'p urinish kerak bo'lgan kadrlar uchun.", en: 'Cheap, quick test takes for shots that need many attempts.' },
  },
  {
    id: 'h3-camera', name: 'MiniMax H3 Max Camera', maker: 'MiniMax', kind: 'video', endpoint: 'minimax/h3-max/camera-controls', dialect: 'spatial', schema: 'sdk',
    accepts: { firstFrame: true }, requires: ['firstFrame'], durations: [2, 15], resolutions: ['480P', '768P', '1080P'], defaultResolution: '768P', maxRefs: 0, price: 0.08, priceUnit: 's', tier: 'control',
    best: { uz: 'Bitta kadr atrofida kamera traektoriyasi: previz kamera kalitlari azimut, balandlik va masofa sifatida yuboriladi.', en: 'Camera path around one frame: previz camera keys are sent as azimuth, elevation and distance.' },
  },
  {
    id: 'flux-3', name: 'FLUX 3 First-Last', maker: 'Black Forest Labs', kind: 'video', endpoint: 'blackforestlabs/flux-3/first-last-frame-to-video', dialect: 'flux', schema: 'sdk',
    accepts: { firstFrame: true, lastFrame: true }, requires: ['firstFrame', 'lastFrame'], durations: [5, 20], resolutions: ['720p', '1080p', '1440p', '2160p'], defaultResolution: '1080p', maxRefs: 0, price: 0.11, priceUnit: 's', tier: 'fast',
    best: { uz: 'Ikki tasdiqlangan kadr orasidagi harakat, 4K gacha.', en: 'Motion between two approved frames, up to 4K.' },
  },
  {
    id: 'nano-pro', name: 'Nano Banana Pro', maker: 'Google', kind: 'image', endpoint: 'fal-ai/nano-banana-pro/edit', dialect: 'image', schema: 'sdk',
    accepts: { firstFrame: true, refs: true }, durations: [0, 0], resolutions: ['1K', '2K', '4K'], defaultResolution: '2K', maxRefs: 10, price: 0.15, priceUnit: 'img', tier: 'quality',
    best: { uz: "Previz kadrini fotorealistik ochilish kadriga aylantiradi, obraz rasmlarini saqlaydi.", en: 'Turns the previz frame into a photoreal keyframe while holding cast references.' },
  },
  {
    id: 'seedream-5', name: 'Seedream 5 Pro', maker: 'ByteDance', kind: 'image', endpoint: 'bytedance/seedream/v5/pro/edit', dialect: 'image', schema: 'sdk',
    accepts: { firstFrame: true, refs: true }, durations: [0, 0], resolutions: ['auto'], defaultResolution: 'auto', maxRefs: 9, price: 0.05, priceUnit: 'img', tier: 'fast',
    best: { uz: "Tez va arzon kalit kadrlar, teri va mato fakturasi yaxshi.", en: 'Fast, cheap keyframes with good skin and fabric texture.' },
  },
  {
    id: 'flux-2-pro', name: 'FLUX.2 Pro', maker: 'Black Forest Labs', kind: 'image', endpoint: 'fal-ai/flux-2-pro/edit', dialect: 'image', schema: 'sdk',
    accepts: { firstFrame: true, refs: true }, durations: [0, 0], resolutions: ['auto'], defaultResolution: 'auto', maxRefs: 8, price: 0.05, priceUnit: 'img', tier: 'quality',
    best: { uz: "Kompozitsiyaga aniq rioya qiladi, plyonka fakturasi tabiiy.", en: 'Holds composition tightly with natural film texture.' },
  },
];

export const modelById = (id: string): ModelInfo => MODELS.find((m) => m.id === id) ?? MODELS[0]!;
export const videoModels = MODELS.filter((m) => m.kind !== 'image');
export const imageModels = MODELS.filter((m) => m.kind === 'image');

export function estimateCost(m: ModelInfo, duration: number, takes = 1): number {
  if (m.price === 0) return 0;
  const clamped = m.priceUnit === 'img' ? 1 : Math.min(Math.max(Math.ceil(duration), m.durations[0]), m.durations[1]);
  return m.price * clamped * takes;
}
