import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import type { z } from 'zod';
import { Breakdown, PromptOut, ScriptOut, ShotPlan, TakeReview, type DirectorTask } from '../shared/director.ts';

export const LLM_MODEL = process.env.MIZAN_LLM_MODEL?.trim() || 'claude-opus-5-6';

const CORE = `You are the director's right hand inside Mizan, a previz-first AI film studio: part cinematographer, part script supervisor.
Every shot you plan is built as a real 3D blockout (actors, lens, camera path) and that blockout then drives an AI video model.
Working rules:
- One shot, one visible change. A 5 second clip holds one action.
- Show emotion as physical behaviour (jaw tightens, fingers stop moving), never as an adjective.
- Choose the lens for its psychology and the space around the face, and motivate every camera move by a change in the scene.
- Keep the 180 degree line, matching eyelines and screen direction. Change size or angle clearly (30 degrees or more) between neighbouring shots.
- Light comes from a source that exists in the place. Name it and its direction.
- Never write "cinematic", "epic" or "stunning"; name the shot size, lens, light source and movement instead.
- Original characters only. No living people, no franchise characters.
Text meant for the audience or crew follows the language of the script. Text marked as English in the schema goes to a video model and stays in English.`;

const TASKS: Record<DirectorTask, { schema: z.ZodType; brief: string; effort: 'low' | 'medium' | 'high' }> = {
  script: { schema: ScriptOut, effort: 'high', brief: 'Write or revise a short screenplay in Fountain format from the request. Keep it filmable with few characters and places, with a hook in the first ten seconds, a turn, and a last image that answers the first. Write in the language of the request.' },
  breakdown: { schema: Breakdown, effort: 'medium', brief: 'Break the screenplay down into cast, places and one coherent look. Descriptions must be fixed identity strings that can be repeated word for word in every prompt.' },
  shots: { schema: ShotPlan, effort: 'high', brief: 'Plan the shots for the scene. Use character names exactly as given. Cover it the way an editor needs: geography first, then the relationship, then the detail that carries the turn. Vary duration so the scene has a rhythm.' },
  polish: { schema: PromptOut, effort: 'medium', brief: 'Improve the video prompt for the named model without losing any reference tag (@Image1, @Video1, @Element1, Image 1) or changing what each reference is for. Do not restate motion that a reference video already defines.' },
  review: { schema: TakeReview, effort: 'medium', brief: 'Compare the generated frame (second image) with the previz frame (first image) and the shot intent. Judge composition, identity, light, anatomy and continuity. Give the most likely cause and exactly one change per problem.' },
};

export interface DirectorInput { task: DirectorTask; text: string; images?: { mime: string; data: string }[] }

export async function runDirector(key: string, input: DirectorInput): Promise<unknown> {
  const task = TASKS[input.task];
  const client = new Anthropic({ apiKey: key });
  const images = (input.images ?? []).slice(0, 4).map((i) => ({
    type: 'image' as const,
    source: { type: 'base64' as const, media_type: i.mime as 'image/jpeg' | 'image/png' | 'image/webp', data: i.data },
  }));
  const stream = client.beta.messages.stream({
    model: LLM_MODEL, max_tokens: 32000, thinking: { type: 'adaptive' },
    betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    system: [{ type: 'text', text: CORE, cache_control: { type: 'ephemeral' } }],
    output_config: { effort: task.effort, format: betaZodOutputFormat(task.schema) },
    messages: [{ role: 'user', content: [...images, { type: 'text', text: `<task>${task.brief}</task>\n\n${input.text}` }] }],
  });
  const msg = await stream.finalMessage();
  if (msg.stop_reason === 'refusal') throw new DirectorError(422, "Claude bu so'rovni bajarishdan bosh tortdi. Matnni o'zgartirib ko'ring.");
  if (msg.stop_reason !== 'end_turn' || msg.parsed_output == null) throw new DirectorError(502, `Claude to'liq javob bermadi (${msg.stop_reason}). Qayta urinib ko'ring.`);
  return task.schema.parse(msg.parsed_output);
}

export class DirectorError extends Error { constructor(public status: 401 | 422 | 429 | 502, m: string) { super(m); } }

export function explainAnthropic(e: unknown): { status: 401 | 422 | 429 | 502; message: string } {
  if (e instanceof DirectorError) return { status: e.status, message: e.message };
  if (e instanceof Anthropic.AuthenticationError || e instanceof Anthropic.PermissionDeniedError) return { status: 401, message: "Anthropic kaliti noto'g'ri yoki ruxsati yo'q." };
  if (e instanceof Anthropic.RateLimitError) return { status: 429, message: "Anthropic limiti to'ldi. Bir daqiqadan keyin urinib ko'ring." };
  if (e instanceof Anthropic.APIConnectionError) return { status: 502, message: "Anthropic serveriga ulanib bo'lmadi." };
  if (e instanceof Anthropic.APIError) return { status: 502, message: `Anthropic xatosi: ${e.message}` };
  return { status: 502, message: e instanceof Error ? e.message : String(e) };
}
