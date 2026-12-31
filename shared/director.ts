import { z } from 'zod';

/** Claude qaytaradigan tuzilmalar. Brauzer ham xuddi shu sxema bilan tekshiradi. */
export const SIZES = ['EWS', 'WS', 'MLS', 'MS', 'MCU', 'CU', 'ECU', 'INSERT'] as const;
export const ANGLES = ['eye', 'low', 'high', 'top', 'worm', 'dutch'] as const;
export const MOVES = ['static', 'dollyIn', 'dollyOut', 'truckL', 'truckR', 'pan', 'tilt', 'craneUp', 'craneDown', 'orbitL', 'orbitR', 'handheld', 'follow', 'lead', 'dollyZoom', 'crash', 'push'] as const;

export const ShotPlan = z.object({
  shots: z.array(z.object({
    label: z.string().describe('Short shot name in the script language'),
    size: z.enum(SIZES), angle: z.enum(ANGLES), move: z.enum(MOVES),
    focal: z.number().describe('Focal length in mm, 14 to 135'),
    subject: z.string().describe('Exact character name the shot frames, or empty for the place'),
    over: z.string().describe('Character whose shoulder the camera is behind for an over-the-shoulder shot, else empty'),
    duration: z.number().describe('Seconds, 1.5 to 12'),
    action: z.string().describe('One visible action, concrete verbs, in English, for the video model'),
    mood: z.string().describe('What the viewer should feel and why this framing does it, in the script language'),
    sound: z.string().describe('Diegetic sound, in English'),
    dialogue: z.array(z.object({ character: z.string(), text: z.string(), tone: z.string() })),
  })),
});
export type ShotPlan = z.infer<typeof ShotPlan>;

export const Breakdown = z.object({
  title: z.string(), logline: z.string(),
  characters: z.array(z.object({
    name: z.string(), age: z.string(), look: z.string().describe('Face, hair, body: concrete, in English'), wardrobe: z.string().describe('Outfit by material and colour, in English'),
    marks: z.string().describe('Two small imperfections that anchor identity, in English'), voice: z.string(),
    build: z.enum(['male', 'female', 'child', 'heavy', 'elder']), outfit: z.enum(['casual', 'coat', 'dress', 'suit']), hair: z.enum(['none', 'short', 'bun', 'long', 'cap', 'hat']),
  })),
  places: z.array(z.object({ name: z.string(), description: z.string(), materials: z.string(), light: z.string().describe('Motivated light source and direction, in English') })),
  look: z.object({ texture: z.string(), palette: z.array(z.string()).describe('Three to five hex colours'), lensFamily: z.string() }),
});
export type Breakdown = z.infer<typeof Breakdown>;

export const ScriptOut = z.object({ title: z.string(), logline: z.string(), script: z.string().describe('Screenplay in Fountain format') });
export type ScriptOut = z.infer<typeof ScriptOut>;

export const PromptOut = z.object({ prompt: z.string(), changes: z.array(z.string()).describe('What changed and why, in the user language, one short line each') });
export type PromptOut = z.infer<typeof PromptOut>;

export const TakeReview = z.object({
  score: z.number().describe('0 to 100'), verdict: z.string(),
  problems: z.array(z.object({ what: z.string(), cause: z.string(), fix: z.string().describe('One single change to try next') })),
});
export type TakeReview = z.infer<typeof TakeReview>;

export type DirectorTask = 'script' | 'breakdown' | 'shots' | 'polish' | 'review';
