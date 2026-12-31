import type { EndpointTypeMap } from '@fal-ai/client/endpoints';
import type { Aspect, JobRequest } from '../shared/types.ts';
import { modelById, type ModelInfo } from '../shared/models.ts';

/**
 * JobRequest -> provayder so'rovi. Har bir funksiya natijasi rasmiy SDK tipiga
 * moslanadi, shuning uchun noto'g'ri maydon nomi `npm run typecheck` da ko'rinadi.
 */
type In<K extends keyof EndpointTypeMap> = EndpointTypeMap[K]['input'];

export class PayloadError extends Error {}

const clamp = (v: number, [a, b]: [number, number]) => Math.min(Math.max(Math.round(v), a), b);
const defined = <T,>(xs: (T | undefined | null | false)[]): T[] => xs.filter((x): x is T => Boolean(x));

const ratioValue: Record<Aspect, number> = { '2.39:1': 2.39, '1.85:1': 1.85, '16:9': 16 / 9, '4:3': 4 / 3, '1:1': 1, '4:5': 0.8, '9:16': 9 / 16 };
/** Provayder qo'llaydigan eng yaqin nisbat. 2.39 uchun 21:9 so'raladi, aniq kesish montajda bajariladi. */
export function nearestAspect<T extends string>(aspect: Aspect, allowed: readonly T[]): T {
  const target = Math.log(ratioValue[aspect]);
  let best = allowed[0]!; let gap = Infinity;
  for (const a of allowed) {
    const [w, h] = a.split(':').map(Number);
    if (!w || !h) continue;
    const d = Math.abs(Math.log(w / h) - target);
    if (d < gap) { gap = d; best = a; }
  }
  return best;
}
const WIDE = ['21:9', '16:9', '4:3', '1:1', '3:4', '9:16'] as const;
const KLING = ['21:9', '16:9', '1:1', '9:16'] as const;
const VACE = ['16:9', '1:1', '9:16'] as const;
const IMG = ['21:9', '16:9', '3:2', '4:3', '1:1', '4:5', '3:4', '9:16'] as const;

/** Seedance/H3 uchun havolalar tartibi. Prompt kompilyatori ham aynan shu tartibni ishlatadi. */
export function orderedImages(r: JobRequest, max: number): string[] {
  return defined([r.firstFrame, r.lastFrame, ...(r.middleFrames ?? []), ...(r.refImages ?? [])]).slice(0, max);
}
export function orderedVideos(r: JobRequest): string[] {
  return defined([r.clayVideo, r.poseVideo, r.depthVideo, r.sourceVideo]);
}

const seed = (r: JobRequest) => (r.seed == null ? {} : { seed: r.seed });
const need = (v: string | undefined, what: string): string => {
  if (!v) throw new PayloadError(`${what} kerak`);
  return v;
};

function seedance(r: JobRequest, m: ModelInfo) {
  const image_urls = orderedImages(r, m.maxRefs);
  const video_urls = orderedVideos(r);
  return {
    prompt: r.prompt, aspect_ratio: nearestAspect(r.aspect, WIDE), generate_audio: r.audio, task: 'reference',
    duration: String(clamp(r.duration, m.durations)) as NonNullable<In<'bytedance/seedance-2.5/us/reference-to-video'>['duration']>,
    resolution: (r.resolution ?? m.defaultResolution) as '480p' | '720p' | '1080p',
    ...(image_urls.length ? { image_urls } : {}), ...(video_urls.length ? { video_urls } : {}),
    ...(r.refAudio?.length ? { audio_urls: r.refAudio } : {}), ...seed(r),
  } satisfies In<'bytedance/seedance-2.5/us/reference-to-video'>;
}

export function buildPayload(r: JobRequest): { endpoint: string; input: Record<string, unknown> } {
  const m = modelById(r.modelId);
  if (m.kind === 'local' || m.id !== r.modelId) throw new PayloadError(`Noma'lum model: ${r.modelId}`);
  const res = r.resolution ?? m.defaultResolution;
  const input = ((): Record<string, unknown> => {
    switch (m.id) {
      case 'h3-3d':
        return {
          video_url: need(r.clayVideo, 'Previz video'), prompt: r.prompt, resolution: res as '480P' | '768P' | '1080P',
          ...(r.refImages?.length || r.firstFrame ? { reference_image_urls: defined([r.firstFrame, ...(r.refImages ?? [])]).slice(0, m.maxRefs) } : {}),
        } satisfies In<'minimax/h3-max/3d-to-video'>;
      case 'seedance-25':
        return seedance(r, m);
      case 'seedance-26':
        return { ...seedance(r, m), resolution: res };
      case 'kling-4': {
        const elements = (r.characters ?? []).filter((c) => c.images.length).slice(0, 7)
          .map((c) => ({ frontal_image_url: c.images[0], ...(c.images.length > 1 ? { reference_image_urls: c.images.slice(1, 4) } : {}) }));
        const video_urls = orderedVideos(r);
        return {
          prompt: r.prompt, duration: clamp(r.duration, m.durations), aspect_ratio: nearestAspect(r.aspect, KLING), resolution: res as '720p' | '1080p',
          ...(r.firstFrame ? { start_image_url: r.firstFrame } : {}), ...(r.lastFrame ? { end_image_url: r.lastFrame } : {}),
          ...(r.middleFrames?.length ? { middle_image_urls: r.middleFrames.slice(0, 8) } : {}),
          ...(elements.length ? { elements } : {}), ...(video_urls.length ? { video_urls } : {}),
        } satisfies In<'kling/v4/reference-to-video'>;
      }
      case 'kling-45':
        return {
          prompt: r.prompt, duration: clamp(r.duration, m.durations), start_image_url: need(r.firstFrame, 'Birinchi kadr'),
          ...(r.lastFrame ? { end_image_url: r.lastFrame } : {}), resolution: res,
        };
      case 'ltx-real':
        return {
          video_url: need(r.clayVideo, 'Previz video'), prompt: r.prompt.startsWith('3DREAL') ? r.prompt : `3DREAL ${r.prompt}`, intensity: 'strong-v2',
          resolution: res as '480p' | '720p', frames_per_second: 24, num_frames: Math.round(Math.min(r.duration, m.durations[1]) * 24) + 1, generate_audio: r.audio,
          ...(r.firstFrame ? { image_url: r.firstFrame } : {}), ...(r.negative ? { negative_prompt: r.negative } : {}), ...seed(r),
        } satisfies In<'fal-ai/ltx-2.3-quality/render-to-real'>;
      case 'vace-pose':
      case 'vace-depth':
        return {
          video_url: need(m.id === 'vace-pose' ? r.poseVideo : r.depthVideo, m.id === 'vace-pose' ? 'Skelet video' : 'Chuqurlik video'),
          prompt: r.prompt, preprocess: false, aspect_ratio: nearestAspect(r.aspect, VACE), resolution: res as '480p' | '580p' | '720p',
          match_input_num_frames: true, match_input_frames_per_second: true,
          ...(r.refImages?.length ? { ref_image_urls: r.refImages.slice(0, m.maxRefs) } : {}),
          ...(r.firstFrame ? { first_frame_url: r.firstFrame } : {}), ...(r.lastFrame ? { last_frame_url: r.lastFrame } : {}),
          ...(r.negative ? { negative_prompt: r.negative } : {}), ...seed(r),
        } satisfies In<'fal-ai/wan-vace-14b/pose'>;
      case 'kling-motion':
        return {
          image_url: need(r.firstFrame, 'Birinchi kadr'), video_url: need(r.clayVideo, 'Previz video'), character_orientation: 'video', keep_original_sound: false, prompt: r.prompt,
        } satisfies In<'fal-ai/kling-video/v3/pro/motion-control'>;
      case 'h3-ref': {
        const reference_video_urls = orderedVideos(r); const reference_image_urls = orderedImages(r, m.maxRefs);
        return {
          prompt: r.prompt, duration: clamp(r.duration, m.durations), aspect_ratio: nearestAspect(r.aspect, WIDE), resolution: res as '480P' | '768P' | '2K' | '4K',
          ...(reference_image_urls.length ? { reference_image_urls } : {}), ...(reference_video_urls.length ? { reference_video_urls } : {}),
          ...(r.refAudio?.length ? { reference_audio_urls: r.refAudio } : {}), ...seed(r),
        } satisfies In<'minimax/h3/reference-to-video'>;
      }
      case 'h3-camera':
        return {
          image_url: need(r.firstFrame, 'Birinchi kadr'), prompt: r.prompt, prompt_expansion_mode: 'balanced', duration: clamp(r.duration, m.durations),
          resolution: res as '480P' | '768P' | '1080P', ...(r.cameraPath?.length ? { camera_trajectory: r.cameraPath } : {}), ...seed(r),
        } satisfies In<'minimax/h3-max/camera-controls'>;
      case 'flux-3':
        return {
          prompt: r.prompt, start_image_url: need(r.firstFrame, 'Birinchi kadr'), end_image_url: need(r.lastFrame, 'Oxirgi kadr'), generate_audio: r.audio,
          duration: clamp(r.duration, m.durations) as NonNullable<In<'blackforestlabs/flux-3/first-last-frame-to-video'>['duration']>,
          aspect_ratio: nearestAspect(r.aspect, WIDE), resolution: res as '720p' | '1080p' | '1440p' | '2160p',
        } satisfies In<'blackforestlabs/flux-3/first-last-frame-to-video'>;
      case 'nano-pro': {
        const image_urls = orderedImages(r, m.maxRefs);
        return { prompt: r.prompt, image_urls, aspect_ratio: nearestAspect(r.aspect, IMG), resolution: res as '1K' | '2K' | '4K', output_format: 'png', num_images: 1, ...seed(r) } satisfies In<'fal-ai/nano-banana-pro/edit'>;
      }
      case 'seedream-5':
        return { prompt: r.prompt, image_urls: orderedImages(r, m.maxRefs), image_size: imageSize(r.aspect), num_images: 1, output_format: 'png' } satisfies In<'bytedance/seedream/v5/pro/edit'>;
      case 'flux-2-pro':
        return { prompt: r.prompt, image_urls: orderedImages(r, m.maxRefs), image_size: imageSize(r.aspect), output_format: 'png', ...seed(r) } satisfies In<'fal-ai/flux-2-pro/edit'>;
      default:
        throw new PayloadError(`Model uchun payload yozilmagan: ${m.id}`);
    }
  })();
  return { endpoint: m.endpoint, input };
}

function imageSize(aspect: Aspect) {
  const r = ratioValue[aspect]; const px = 1920 * 1080;
  const width = Math.round(Math.sqrt(px * r) / 16) * 16;
  return { width, height: Math.round(width / r / 16) * 16 };
}

/* ---------- Dublni yaxshilash vositalari ---------- */
export type ToolId = 'upscale' | 'lipsync' | 'foley';
export interface ToolRequest { tool: ToolId; videoUrl: string; audioUrl?: string; prompt?: string; duration?: number }
export function buildTool(r: ToolRequest): { endpoint: string; input: Record<string, unknown> } {
  switch (r.tool) {
    case 'upscale':
      return { endpoint: 'topaz/upscale/video/generative', input: { video_url: r.videoUrl, model: 'Starlight Precise 2.6', H264_output: true } satisfies In<'topaz/upscale/video/generative'> };
    case 'lipsync':
      return { endpoint: 'fal-ai/sync-lipsync/v3', input: { video_url: r.videoUrl, audio_url: need(r.audioUrl, 'Ovoz fayli'), sync_mode: 'cut_off' } satisfies In<'fal-ai/sync-lipsync/v3'> };
    case 'foley':
      return { endpoint: 'fal-ai/mmaudio-v2', input: { video_url: r.videoUrl, prompt: r.prompt || 'natural foley and ambience, no music', negative_prompt: 'music, speech', duration: r.duration ?? 8 } satisfies In<'fal-ai/mmaudio-v2'> };
    default:
      throw new PayloadError("Noma'lum vosita");
  }
}

export const TOOL_ENDPOINTS = ['topaz/upscale/video/generative', 'fal-ai/sync-lipsync/v3', 'fal-ai/mmaudio-v2'];
