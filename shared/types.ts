/** Loyihaning yagona ma'lumot modeli. Server va brauzer bir xil tiplardan foydalanadi. */

export type Vec3 = [number, number, number];
export type Aspect = '2.39:1' | '1.85:1' | '16:9' | '4:3' | '1:1' | '4:5' | '9:16';

/* ---------- Skelet ---------- */
export type JointName =
  | 'hips' | 'spine' | 'chest' | 'neck' | 'head'
  | 'upperArmL' | 'foreArmL' | 'handL' | 'upperArmR' | 'foreArmR' | 'handR'
  | 'thighL' | 'shinL' | 'footL' | 'thighR' | 'shinR' | 'footR';

/**
 * Poza: tana Euler burchaklarda (gradus), oyoq-qo'llar yo'nalish vektorlarida.
 * Yo'nalishlar qo'l uchun ko'krak fazosida, oyoq uchun tos fazosida beriladi.
 */
export interface Pose {
  hips: Vec3; spine: Vec3; chest: Vec3; neck: Vec3; head: Vec3;
  armL: [Vec3, Vec3]; armR: [Vec3, Vec3];
  legL: [Vec3, Vec3]; legR: [Vec3, Vec3];
  handL: Vec3; handR: Vec3;
  /** Oyoq panjasi egilishi (gradus): musbat = tovon ko'tarilgan */
  footL: number; footR: number;
  /** Tos balandligi metrda. null = oyoqlar yerga avtomatik qo'yiladi */
  seat: number | null;
}

export type Outfit = 'base' | 'casual' | 'coat' | 'dress' | 'suit';
export type Hair = 'none' | 'short' | 'bun' | 'long' | 'cap' | 'hat';
export type Build = 'male' | 'female' | 'child' | 'heavy' | 'elder';

/* ---------- Obrazlar ---------- */
export interface MediaRef { id: string; name: string; kind: 'image' | 'video' | 'audio'; mime: string }

export interface Character {
  id: string; name: string; tape: string;
  build: Build; height: number; outfit: Outfit; hair: Hair;
  skin: string; clothTop: string; clothBottom: string; hairColor: string;
  age: string; look: string; wardrobe: string; marks: string; voice: string; voiceId?: string;
  refs: MediaRef[];
}

export interface Place { id: string; name: string; description: string; materials: string; light: string; refs: MediaRef[] }

export interface Look {
  stockId: string; texture: string; palette: string[]; lensFamily: string; references: string; negative: string;
}

/* ---------- Sahna ---------- */
export type PropKind =
  | 'wall' | 'wallDoor' | 'wallWindow' | 'floor' | 'platform' | 'stairs' | 'column' | 'building'
  | 'table' | 'chair' | 'bench' | 'sofa' | 'bed' | 'counter' | 'shelf' | 'desk'
  | 'lamp' | 'streetLamp' | 'pendant' | 'car' | 'train' | 'tree' | 'rock' | 'crate' | 'barrel'
  | 'suitcase' | 'phone' | 'cup' | 'door' | 'fence' | 'sign' | 'screen' | 'arch';

export interface Prop { id: string; kind: PropKind; name: string; x: number; y: number; z: number; rot: number; sx: number; sy: number; sz: number; color: string }

export type LightKind = 'spot' | 'point' | 'sun' | 'soft';
export interface Light {
  id: string; name: string; kind: LightKind; x: number; y: number; z: number;
  tx: number; ty: number; tz: number; intensity: number; kelvin: number; gel: string | null; softness: number; cone: number; shadow: boolean; on: boolean;
}

export interface Env {
  skyTop: string; skyBottom: string; ground: string; groundMat: 'studio' | 'asphalt' | 'wet' | 'sand' | 'snow' | 'wood' | 'grass' | 'tile';
  fog: number; haze: number; ambient: number; weather: 'none' | 'rain' | 'snow' | 'dust'; exposure: number;
}

export interface Stage { props: Prop[]; lights: Light[]; env: Env }

export interface ActorKey { id: string; t: number; x: number; z: number; y: number; rot: number; pose: string; custom?: Pose }
export type LookTarget = { type: 'none' } | { type: 'camera' } | { type: 'actor'; id: string };
export interface ActorTrack { characterId: string; keys: ActorKey[]; look: LookTarget; clipId?: string; energy: number }

export interface CameraKey { id: string; t: number; pos: Vec3; target: Vec3; focal: number; roll: number; focus: number | null }
export interface CameraRig {
  keys: CameraKey[]; ease: 'linear' | 'smooth' | 'in' | 'out'; shake: number;
  tstop: number; followId: string | null; lookId: string | null; focusId: string | null;
}

/* ---------- Kadrlar ---------- */
export type ShotSize = 'EWS' | 'WS' | 'MLS' | 'MS' | 'MCU' | 'CU' | 'ECU' | 'INSERT';
export type ShotAngle = 'eye' | 'low' | 'high' | 'top' | 'worm' | 'dutch';
export type MoveId =
  | 'static' | 'dollyIn' | 'dollyOut' | 'truckL' | 'truckR' | 'pan' | 'tilt' | 'craneUp' | 'craneDown'
  | 'orbitL' | 'orbitR' | 'handheld' | 'follow' | 'lead' | 'dollyZoom' | 'crash' | 'push';

export interface DialogueLine { characterId: string; text: string; tone: string }

export interface Shot {
  id: string; sceneId: string; label: string; size: ShotSize; angle: ShotAngle; move: MoveId; role: string;
  duration: number; action: string; mood: string; sound: string; dialogue: DialogueLine[];
  camera: CameraRig; actors: ActorTrack[];
  modelId: string; imageModelId: string; controls: ControlFlags; promptOverride: string | null; note: string;
  circleTakeId: string | null; keyframeTakeId: string | null; endframeTakeId?: string | null; grade: Partial<Grade> | null;
}

export interface ControlFlags { clay: boolean; pose: boolean; depth: boolean; firstFrame: boolean; lastFrame: boolean; refs: boolean; audio: boolean }

export interface Scene {
  id: string; heading: string; inside: 'INT' | 'EXT'; time: string; synopsis: string; placeId: string | null; stage: Stage; mood: string;
}

export type TakeKind = 'previz' | 'still' | 'video';
export interface Take {
  id: string; shotId: string; kind: TakeKind; modelId: string; mediaId: string; mime: string; posterId: string | null;
  duration: number; prompt: string; seed: number | null; rating: number; note: string; match: number | null; cost: number; createdAt: number;
}

/* ---------- Montaj ---------- */
export type Transition = 'cut' | 'dissolve' | 'fadeIn' | 'fadeOut' | 'dipWhite';
export interface Clip {
  id: string; shotId: string; takeId: string | null; in: number; out: number; speed: number; transition: Transition; transitionLen: number; volume: number;
}
export type AudioTrackId = 'dialogue' | 'sfx' | 'music';
export interface AudioClip {
  id: string; track: AudioTrackId; name: string; start: number; duration: number; offset: number; gain: number; fadeIn: number; fadeOut: number;
  source: { type: 'media'; id: string } | { type: 'synth'; preset: string; seed: number };
  prompt?: string; characterId?: string;
}
export interface TitleClip { id: string; text: string; start: number; duration: number; style: 'title' | 'lower' | 'subtitle' }
export interface Cut { clips: Clip[]; audio: AudioClip[]; titles: TitleClip[]; duckMusic: boolean }

/* ---------- Rang ---------- */
export interface Grade {
  stockId: string; exposure: number; contrast: number; pivot: number; saturation: number; temp: number; tint: number;
  lift: Vec3; gamma: Vec3; gain: Vec3; halation: number; bloom: number; grain: number; vignette: number; fade: number; lutId: string | null; lutMix: number;
}

export interface MotionClip { id: string; name: string; fps: number; frames: Pose[] }

export interface Project {
  v: 1; id: string; title: string; logline: string; genre: string; aspect: Aspect; fps: 24 | 25 | 30; sensorId: string;
  script: string; cast: Character[]; places: Place[]; look: Look; scenes: Scene[]; shots: Shot[]; takes: Take[]; cut: Cut; grade: Grade;
  motion: MotionClip[]; luts: { id: string; name: string; mediaId: string }[]; spent: number; createdAt: number; updatedAt: number;
}

/* ---------- API ---------- */
export interface HealthInfo {
  ok: true; mode: 'live' | 'demo'; providers: { fal: boolean; anthropic: boolean; elevenlabs: boolean }; locked: boolean; needCode: boolean; llmModel: string;
}
export interface JobRequest {
  modelId: string; prompt: string; negative?: string; duration: number; aspect: Aspect; resolution?: string; seed?: number | null; audio: boolean;
  /** Fayllar /api/upload orqali olingan URL manzillar */
  clayVideo?: string; poseVideo?: string; depthVideo?: string; firstFrame?: string; lastFrame?: string; middleFrames?: string[];
  refImages?: string[]; refAudio?: string[]; sourceVideo?: string;
  cameraPath?: { time: number; azimuth: number; elevation: number; distance: number }[];
  characters?: { name: string; images: string[] }[];
}
export interface JobStatus { id: string; state: 'queued' | 'running' | 'done' | 'error'; position?: number; logs?: string[]; url?: string; mime?: string; error?: string; seed?: number | null }
