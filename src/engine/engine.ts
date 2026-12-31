import * as THREE from 'three';
import type { Aspect, Character, Grade, Light, MotionClip, Prop, Shot, Stage, Vec3 } from '../../shared/types.ts';
import { defaultGrade, type Lut3 } from '../color/grade.ts';
import { gate, sensorById, vfov } from '../film/optics.ts';
import { wildWalls } from '../film/room.ts';
import { B, buildRig, type Rig } from './body.ts';
import { actorAt, headAt, shotCam, type CamState } from './evaluate.ts';
import { actorClay, actorFilm, clayMaterial, filmMaterial, groundClay, groundFilm, lightColor, shared, WETNESS } from './materials.ts';
import { applyLook, applyPose } from './pose.ts';
import { AO, COMPOSITE, DEVELOP, DOF, Grader, MAXL, Pyramid, Quad, rt, SIGNAL } from './post.ts';
import { propPieces } from './props.ts';
import { drawPose, posePoints, type PosePoints } from './openpose.ts';

export type PassId = 'film' | 'clay' | 'skeleton' | 'pose' | 'depth' | 'edge' | 'mask';
export interface World { stage: Stage; cast: Character[]; motion: MotionClip[]; sensorId: string; aspect: Aspect; key: string }
export interface FreeView { pos: Vec3; target: Vec3; fov: number }
export interface FrameOpts { pass: PassId; w: number; h: number; grade?: Grade | null; lut?: Lut3 | null; fast?: boolean; free?: FreeView | null; highlight?: string | null; still?: boolean; hide?: string[]; split?: number }
export interface FrameInfo { cam: CamState; view: THREE.Matrix4; proj: THREE.Matrix4 }

interface PropNode { key: string; group: THREE.Group; clay: THREE.Mesh[]; film: THREE.Mesh[] }
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), m4 = new THREE.Matrix4();
const SKY = new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, uniforms: { a: { value: new THREE.Color() }, b: { value: new THREE.Color() }, k: { value: 1 }, sun: { value: new THREE.Vector3(0, 1, 0) }, sc: { value: new THREE.Color(0) } }, vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position = p.xyww; }',
  fragmentShader: `varying vec3 d; uniform vec3 a,b,sun,sc; uniform float k; float h(vec3 p){ p=fract(p*.1031); p+=dot(p,p.zyx+31.32); return fract((p.x+p.y)*p.z); } float n(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(h(i),h(i+vec3(1,0,0)),f.x),mix(h(i+vec3(0,1,0)),h(i+vec3(1,1,0)),f.x),f.y),mix(mix(h(i+vec3(0,0,1)),h(i+vec3(1,0,1)),f.x),mix(h(i+vec3(0,1,1)),h(i+vec3(1,1,1)),f.x),f.y),f.z); }
  void main(){ vec3 r = normalize(d); float y = max(r.y, 0.); vec3 c = mix(b, a, pow(smoothstep(0., .62, y), .7)); vec2 q = r.xz/(y+.16); float cl = n(vec3(q*1.4,1.))*.5+n(vec3(q*3.1,4.))*.3+n(vec3(q*6.7,9.))*.2; c = mix(c, mix(b, a, .25)*1.18, smoothstep(.48,.78,cl)*.5*smoothstep(0.,.14,y)); float s = max(dot(r, sun), 0.); c += sc*(pow(s, 900.)*30. + pow(s, 22.)*.28); gl_FragColor = vec4(c*k, 1.); }`,
});

/** Yagona WebGL kontekst: barcha ko'rinishlar shu dvigateldan o'z 2D canvas'iga ko'chiriladi. */
/** Kunduzi ko'cha chiroqlari va deraza nurlari o'chiq turadi */
const OUTDOOR = new Set(['building', 'streetLamp', 'car', 'train']);
const daylit = (hex: string) => { const c = new THREE.Color(hex).convertLinearToSRGB(); return c.r * 0.3 + c.g * 0.59 + c.b * 0.11 > 0.3; };
/** Olib qo'yilgan devor: kadrda ko'rinmaydi, lekin soyasi qoladi, shunda xona yorug'ligi buzilmaydi */
const GHOST = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
export class Engine {
  readonly renderer: THREE.WebGLRenderer; readonly canvas: HTMLCanvasElement; readonly quad = new Quad(); readonly grader: Grader;
  private scene = new THREE.Scene(); private cam = new THREE.PerspectiveCamera(40, 1, 0.08, 400); private mirror = new THREE.PerspectiveCamera(); private filmL = new THREE.Group(); private clayL = new THREE.Group(); private props = new Map<string, PropNode>(); private rigs = new Map<string, { key: string; rig: Rig }>();
  private ground: THREE.Mesh; private sky: THREE.Mesh; private stageKey = ''; private lightKey = ''; private envKey = ''; private pmrem: THREE.PMREMGenerator; private envRT: THREE.WebGLRenderTarget | null = null; private rain: THREE.Mesh | null = null; private rainKey = '';
  private lights: { l: Light; col: THREE.Color; obj: THREE.Light }[] = []; private pyr: Pyramid; private targets: { w: number; h: number; main: THREE.WebGLRenderTarget; ao: THREE.WebGLRenderTarget; a: THREE.WebGLRenderTarget; b: THREE.WebGLRenderTarget; ldr: THREE.WebGLRenderTarget; refl: THREE.WebGLRenderTarget; nrm: THREE.WebGLRenderTarget } | null = null;
  private ao = AO(); private comp = COMPOSITE(); private dof = DOF(); private dev = DEVELOP(); private sig = SIGNAL(); private normalMat = new THREE.MeshNormalMaterial(); private claySun: THREE.DirectionalLight; private ring: THREE.Mesh; lost = false;

  constructor(canvas?: HTMLCanvasElement) {
    this.canvas = canvas ?? document.createElement('canvas'); const r = (this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: false, alpha: false, powerPreference: 'high-performance', preserveDrawingBuffer: true })); r.setPixelRatio(1); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFShadowMap; r.toneMapping = THREE.NoToneMapping; r.info.autoReset = true;
    this.canvas.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.lost = true; }); this.canvas.addEventListener('webglcontextrestored', () => { this.lost = false; this.envKey = ''; });
    this.grader = new Grader(r, this.quad); this.pyr = new Pyramid(this.quad); this.pmrem = new THREE.PMREMGenerator(r);
    this.ground = new THREE.Mesh(new THREE.PlaneGeometry(600, 600).rotateX(-Math.PI / 2), groundClay); this.ground.receiveShadow = true; this.sky = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 24), SKY); this.sky.frustumCulled = false; this.sky.renderOrder = -10;
    const hemi = new THREE.HemisphereLight('#ffffff', '#6f6f70', 2.5); const key = (this.claySun = new THREE.DirectionalLight('#ffffff', 2.1)); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); const c = key.shadow.camera; c.left = c.bottom = -11; c.right = c.top = 11; c.near = 1; c.far = 60; key.shadow.bias = -0.0004; key.shadow.normalBias = 0.055; key.shadow.radius = 3; this.clayL.add(hemi, key, key.target);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.44, 0.5, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#5aa9ff', transparent: true, depthTest: true })); this.ring.visible = false;
    this.scene.add(this.ground, this.sky, this.filmL, this.clayL, this.ring); this.scene.background = null;
  }

  /* ---------- Sahnani moslash ---------- */
  sync(w: World) {
    const st = w.stage; const day = daylit(st.env.skyTop); const pk = `${day}${JSON.stringify(st.props)}`; if (pk !== this.stageKey) { this.stageKey = pk; this.syncProps(st.props, day); }
    const lk = JSON.stringify(st.lights); if (lk !== this.lightKey) { this.lightKey = lk; this.syncLights(st.lights); }
    const e = st.env, ek = JSON.stringify([e, st.lights.filter((l) => l.kind === 'sun')]); if (ek !== this.envKey) { this.envKey = ek; this.syncEnv(st); }
  }
  private syncProps(ps: Prop[], day: boolean) {
    const seen = new Set<string>();
    for (const p of ps) {
      seen.add(p.id); const off = day && OUTDOOR.has(p.kind); const key = `${p.kind}|${p.color}|${off}`; let n = this.props.get(p.id);
      if (!n || n.key !== key) { if (n) this.scene.remove(n.group); const group = new THREE.Group(); const clay: THREE.Mesh[] = [], film: THREE.Mesh[] = []; for (const pc of propPieces(p.kind)) { const glow = pc.surf === 'glow' || pc.surf === 'glowCool'; const a = new THREE.Mesh(pc.geo, clayMaterial(pc.surf)), b = new THREE.Mesh(pc.geo, filmMaterial(glow && off ? 'glass' : pc.surf, p.color)); a.castShadow = a.receiveShadow = true; b.castShadow = !glow; b.receiveShadow = true; b.userData.mat = b.material; clay.push(a); film.push(b); group.add(a, b); } n = { key, group, clay, film }; this.props.set(p.id, n); this.scene.add(group); }
      n.group.position.set(p.x, p.y, p.z); n.group.rotation.y = THREE.MathUtils.degToRad(p.rot); n.group.scale.set(p.sx, p.sy, p.sz); n.group.updateMatrixWorld(true);
    }
    for (const [id, n] of this.props) if (!seen.has(id)) { this.scene.remove(n.group); this.props.delete(id); }
  }
  private syncLights(ls: Light[]) {
    for (const o of this.lights) { this.filmL.remove(o.obj); if (o.obj instanceof THREE.SpotLight || o.obj instanceof THREE.DirectionalLight) this.filmL.remove(o.obj.target); o.obj.dispose(); } this.lights = []; let shadows = 0;
    for (const l of ls) {
      if (!l.on) continue; const col = lightColor(l.kelvin); if (l.gel) col.multiply(new THREE.Color(l.gel)).multiplyScalar(1.6); let o: THREE.Light;
      if (l.kind === 'point') { o = new THREE.PointLight(col, l.intensity * 0.55, 0, 2); }
      else if (l.kind === 'sun') { const d = new THREE.DirectionalLight(col, l.intensity * 0.07); d.target.position.set(l.tx, l.ty, l.tz); this.filmL.add(d.target); const c = d.shadow.camera; c.left = c.bottom = -16; c.right = c.top = 16; c.near = 0.5; c.far = 90; d.shadow.mapSize.set(2048, 2048); d.shadow.bias = -0.0003; d.shadow.normalBias = 0.03; d.shadow.radius = 1 + l.softness * 5; o = d; }
      else { const s = new THREE.SpotLight(col, l.intensity, 0, THREE.MathUtils.degToRad(Math.min(l.cone, 160)) / 2, l.kind === 'soft' ? 1 : 0.25 + l.softness * 0.7, 2); s.target.position.set(l.tx, l.ty, l.tz); this.filmL.add(s.target); s.shadow.mapSize.set(1024, 1024); s.shadow.bias = -0.0006; s.shadow.normalBias = 0.045; s.shadow.camera.near = 0.2; s.shadow.camera.far = 40; s.shadow.radius = l.kind === 'soft' ? 9 : 1.5 + l.softness * 5; o = s; }
      o.position.set(l.x, l.y, l.z); if (l.shadow && l.kind !== 'point' && shadows < 4) { o.castShadow = true; shadows++; } this.filmL.add(o); this.lights.push({ l, col, obj: o });
    }
  }
  private syncEnv(st: Stage) {
    const e = st.env; const a = new THREE.Color(e.skyTop), b = new THREE.Color(e.skyBottom); const U = SKY.uniforms; U.a!.value.copy(a); U.b!.value.copy(b); U.k!.value = 1; const sun = st.lights.find((l) => l.kind === 'sun' && l.on); if (sun) { U.sun!.value.set(sun.x - sun.tx, sun.y - sun.ty, sun.z - sun.tz).normalize(); U.sc!.value.copy(lightColor(sun.kelvin)).multiplyScalar(Math.min(sun.intensity / 60, 1.4)); } else U.sc!.value.setRGB(0, 0, 0);
    this.envRT?.dispose(); const s = new THREE.Scene(); const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), new THREE.MeshBasicMaterial({ side: THREE.BackSide, vertexColors: true })); const g = dome.geometry, p = g.attributes.position!, c = new Float32Array(p.count * 3); const gr = new THREE.Color(e.ground).multiplyScalar(0.5).lerp(b, 0.25);
    for (let i = 0; i < p.count; i++) { const y = p.getY(i) / 10; const q = y > 0 ? b.clone().lerp(a, Math.min(y * 1.5, 1)) : b.clone().lerp(gr, Math.min(-y * 5, 1)); q.toArray(c, i * 3); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); s.add(dome); this.envRT = this.pmrem.fromScene(s, 0.03, 0.1, 50); g.dispose();
  }
  /** Aktyorlarni t vaqtdagi pozaga qo'yadi */
  private poseActors(s: Shot, w: World, t: number, cam: CamState | null, hide: string[]): PosePoints[] {
    const seen = new Set<string>(), out: PosePoints[] = [];
    for (const tr of s.actors) {
      const c = w.cast.find((x) => x.id === tr.characterId); if (!c) continue; seen.add(c.id); const key = [c.build, c.outfit, c.hair, c.height, c.tape, c.skin, c.clothTop, c.clothBottom, c.hairColor].join('|'); let e = this.rigs.get(c.id);
      if (!e || e.key !== key) { if (e) this.scene.remove(e.rig.root); e = { key, rig: buildRig(c, actorClay, actorFilm) }; this.rigs.set(c.id, e); this.scene.add(e.rig.root); }
      const st = actorAt(tr, t, w.motion), r = e.rig; r.root.visible = !hide.includes(c.id); r.root.position.set(st.x, st.y, st.z); r.root.rotation.y = THREE.MathUtils.degToRad(st.rot); r.root.updateMatrixWorld(true); if (c.build === 'elder') { st.pose.spine = [st.pose.spine[0] + 7, st.pose.spine[1], st.pose.spine[2]]; st.pose.neck = [st.pose.neck[0] + 9, st.pose.neck[1], st.pose.neck[2]]; st.pose.head = [st.pose.head[0] - 11, st.pose.head[1], st.pose.head[2]]; } applyPose(r, st.pose);
      let target: THREE.Vector3 | null = null; if (tr.look.type === 'camera' && cam) target = v.set(...cam.pos).clone(); else if (tr.look.type === 'actor') { const id = tr.look.id; const o = s.actors.find((x) => x.characterId === id), oc = w.cast.find((x) => x.id === id); if (o && oc && id !== c.id) target = new THREE.Vector3(...headAt(o, oc, t)); }
      const down = st.poseId === 'lie' || st.poseId === 'collapse'; applyLook(r, target, down ? 0 : 1); r.root.updateMatrixWorld(true); if (r.root.visible) out.push(posePoints(r));
    }
    for (const [id, e] of this.rigs) if (!seen.has(id)) { e.rig.root.visible = false; } return out;
  }
  private weather(st: Stage, t: number, cam: THREE.Vector3) {
    const kind = st.env.weather, key = kind; if (key !== this.rainKey) { this.rainKey = key; if (this.rain) { this.scene.remove(this.rain); this.rain.geometry.dispose(); (this.rain.material as THREE.Material).dispose(); this.rain = null; }
      if (kind !== 'none') { const n = kind === 'rain' ? 5200 : 2600; const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const s = new Float32Array(n * 4); for (let i = 0; i < s.length; i++) s[i] = ((Math.sin(i * 127.1) * 43758.5453) % 1 + 1) % 1; g.setAttribute('s', new THREE.InstancedBufferAttribute(s, 4)); g.instanceCount = n;
        const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: kind === 'dust' ? THREE.AdditiveBlending : THREE.NormalBlending, uniforms: { t: { value: 0 }, c: { value: new THREE.Vector3() }, col: { value: new THREE.Color() } }, defines: { K: kind === 'rain' ? 0 : kind === 'snow' ? 1 : 2 }, vertexShader: `attribute vec4 s; uniform float t; uniform vec3 c; varying vec2 q; varying float f; void main(){ vec3 box = vec3(22., 11., 22.); vec3 vel = K==0 ? vec3(.7,-9.,.3) : K==1 ? vec3(.35,-1.,.12) : vec3(.12,.03,.07); vec3 p = s.xyz*box + vel*t*(.8+.4*s.w); if(K>0) p += vec3(sin(t*.9+s.w*40.), sin(t*.7+s.x*30.)*.4, cos(t*.8+s.y*40.))*.22; p = mod(p - c + box*.5, box) - box*.5 + c; vec4 v = viewMatrix*vec4(p,1.); vec3 d = K==0 ? mat3(viewMatrix)*vec3(.026,-.34,.012) : vec3(0.,.02*(.5+s.w),0.); float w = K==0 ? .0021 : K==1 ? .0095*(.5+s.w) : .0042*(.4+s.w); if(K>0){ v.xy += vec2(position.x, position.y*2.-1.)*w; } else { v.xyz += d*position.y; v.x += position.x*w*max(1., -v.z*.32); } q = vec2(position.x, position.y*2.-1.); f = smoothstep(.25, 1.1, -v.z)*smoothstep(12., 6., -v.z)*step(0., p.y); gl_Position = projectionMatrix*v; }`, fragmentShader: `varying vec2 q; varying float f; uniform vec3 col; void main(){ float a = K==0 ? (1.-abs(q.x))*(1.-q.y*q.y)*.2 : smoothstep(1., .2, length(q))*(K==1?.85:.3); gl_FragColor = vec4(col, a*f); }` });
        this.rain = new THREE.Mesh(g, m); this.rain.frustumCulled = false; this.rain.renderOrder = 5; this.scene.add(this.rain); } }
    if (this.rain) { const U = (this.rain.material as THREE.ShaderMaterial).uniforms; U.t!.value = t; U.c!.value.copy(cam); const amb = new THREE.Color(st.env.skyBottom).lerp(new THREE.Color('#ffffff'), kind === 'snow' ? 0.75 : 0.4); let lum = st.env.ambient * 0.4; for (const l of this.lights) lum += Math.min(l.l.intensity / 420, 0.45); U.col!.value.copy(amb).multiplyScalar(Math.min(lum, 1.5)); }
  }
  private ensure(w: number, h: number) {
    if (this.targets?.w === w && this.targets.h === h) return this.targets; if (this.targets) for (const x of Object.values(this.targets)) if (x instanceof THREE.WebGLRenderTarget) x.dispose();
    const mk = (s: number) => { const d = new THREE.DepthTexture(w, h, THREE.FloatType); d.minFilter = d.magFilter = THREE.NearestFilter; return rt(w, h, { depthBuffer: true, depthTexture: d, samples: s }); };
    return (this.targets = { w, h, main: mk(4), ao: rt(w / 2, h / 2), a: rt(w, h), b: rt(w, h), ldr: rt(w, h, { type: THREE.UnsignedByteType }), refl: rt(w / 2, h / 2, { depthBuffer: true }), nrm: rt(w, h, { type: THREE.UnsignedByteType, depthBuffer: true }) });
  }
  private setMode(film: boolean) { this.filmL.visible = film; this.clayL.visible = !film; this.sky.visible = film; for (const n of this.props.values()) { for (const m of n.clay) m.visible = !film; for (const m of n.film) { m.visible = film; m.material = m.userData.mat; } } for (const e of this.rigs.values()) { e.rig.clay.visible = !film; e.rig.film.visible = film; } }

  /** Bitta kadr. Natija this.canvas ichida; `pose` va `skeleton` qatlamlari ctx berilganda ustiga chiziladi. */
  frame(s: Shot, t: number, w: World, o: FrameOpts, ctx?: CanvasRenderingContext2D): FrameInfo {
    const W = Math.max(16, Math.round(o.w)), H = Math.max(16, Math.round(o.h)); this.sync(w); const sensor = sensorById(w.sensorId); const cs = shotCam(s, w.cast, t, o.still); const cam = this.cam;
    if (o.free) { cam.fov = o.free.fov; cam.position.set(...o.free.pos); cam.up.set(0, 1, 0); cam.lookAt(...o.free.target); } else { cam.fov = THREE.MathUtils.radToDeg(vfov(cs.focal, sensor, w.aspect)); cam.position.set(...cs.pos); cam.up.set(0, 1, 0); const d = v.set(...cs.target).sub(v2.set(...cs.pos)); if (Math.hypot(d.x, d.z) < 1e-3) cam.up.set(0, 0, -1); cam.lookAt(...cs.target); cam.rotateZ(THREE.MathUtils.degToRad(cs.roll)); }
    cam.aspect = W / H; cam.updateProjectionMatrix(); cam.updateMatrixWorld(true); const people = this.poseActors(s, w, t, cs, o.hide ?? []); const info: FrameInfo = { cam: cs, view: cam.matrixWorldInverse.clone(), proj: cam.projectionMatrix.clone() };
    if (o.pass === 'pose') { if (ctx) { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, ctx.canvas.width, ctx.canvas.height); drawPose(ctx, people, info, ctx.canvas.width, ctx.canvas.height); } return info; }
    if (this.renderer.domElement.width !== W || this.renderer.domElement.height !== H) this.renderer.setSize(W, H, false); const film = o.pass === 'film', r = this.renderer, T = this.ensure(W, H), env = w.stage.env; shared.uTime.value = t; shared.uRain.value = env.weather === 'rain' ? 1 : 0;
    this.setMode(film); for (const id of wildWalls(w.stage, [cam.position.x, cam.position.y, cam.position.z], o.free ? o.free.target : cs.target)) { const n = this.props.get(id); if (n) { for (const m of n.clay) m.visible = false; for (const m of n.film) m.material = GHOST; } } this.ring.visible = false; if (o.highlight && o.free) { const tr = s.actors.find((x) => x.characterId === o.highlight); if (tr) { const a = actorAt(tr, t, w.motion); this.ring.position.set(a.x, a.y + 0.012, a.z); this.ring.visible = true; } }
    if (film) { this.weather(w.stage, t, cam.position); if (this.rain) this.rain.visible = true; } else if (this.rain) this.rain.visible = false;
    this.ground.material = film ? groundFilm(env) : groundClay; this.scene.environment = film ? this.envRT!.texture : null; this.scene.environmentIntensity = env.ambient; const ctr = s.actors[0] ? actorAt(s.actors[0], t, w.motion) : { x: 0, z: 0 }; if (!film) { this.claySun.position.set(ctr.x + 5, 13, ctr.z + 7); this.claySun.target.position.set(ctr.x, 0, ctr.z); } else for (const l of this.lights) if (l.l.kind === 'sun') { const d = v.set(l.l.x - l.l.tx, l.l.y - l.l.ty, l.l.z - l.l.tz).normalize().multiplyScalar(40); (l.obj as THREE.DirectionalLight).target.position.set(ctr.x, 0, ctr.z); l.obj.position.set(ctr.x + d.x, d.y, ctr.z + d.z); }
    r.setClearColor(film ? 0x000000 : 0x3a3a3a, 1); const wet = film ? Math.max(WETNESS[env.groundMat], env.weather === 'rain' ? 0.75 : 0) : 0; shared.uWet.value = wet;
    if (o.pass === 'mask') { return this.maskPass(s, w, info, ctx); }
    if (wet > 0.01) {
      const mc = this.mirror; mc.projectionMatrix.copy(cam.projectionMatrix); mc.projectionMatrixInverse.copy(cam.projectionMatrixInverse); mc.position.set(cam.position.x, -cam.position.y, cam.position.z); const f = cam.getWorldDirection(v); const up = v2.set(0, 1, 0).applyQuaternion(cam.quaternion); mc.up.set(-up.x, up.y, -up.z).multiplyScalar(1); mc.up.set(up.x, -up.y, up.z).negate(); mc.lookAt(mc.position.x + f.x, mc.position.y - f.y, mc.position.z + f.z); mc.updateMatrixWorld(true);
      shared.uReflM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(mc.projectionMatrix).multiply(mc.matrixWorldInverse); this.ground.visible = false; if (this.rain) this.rain.visible = false; shared.uRefl.value = null; r.setRenderTarget(T.refl); r.clear(); r.render(this.scene, mc); this.ground.visible = true; if (this.rain) this.rain.visible = true; shared.uRefl.value = T.refl.texture;
    }
    r.setRenderTarget(T.main); r.clear(); r.render(this.scene, cam); const near = cam.near, far = cam.far; const D = (m: THREE.ShaderMaterial) => { const q = m.uniforms; q.dep!.value = T.main.depthTexture; q.iproj!.value.copy(cam.projectionMatrixInverse); q.iview!.value.copy(cam.matrixWorld); q.near!.value = near; q.far!.value = far; q.res!.value.set(W, H); return q; };
    if (o.pass === 'edge') { const vis = this.sky.visible; this.sky.visible = false; this.scene.overrideMaterial = this.normalMat; r.setClearColor(0x8080ff, 1); r.setRenderTarget(T.nrm); r.clear(); r.render(this.scene, cam); this.scene.overrideMaterial = null; this.sky.visible = vis; }
    if (o.pass === 'depth' || o.pass === 'edge') { const q = D(this.sig); q.nrm!.value = T.nrm.texture; q.mode!.value = o.pass === 'depth' ? 0 : 1; let zn = 50; for (const p of people) for (const x of p.pts) { v.copy(x).applyMatrix4(cam.matrixWorldInverse); if (-v.z > 0.2) zn = Math.min(zn, -v.z); } if (zn > 40) zn = Math.max(0.4, cs.focus * 0.5); q.zn!.value = zn * 0.82; q.zf!.value = Math.max(zn * 7, 14); this.quad.draw(r, this.sig, null); return this.out(info, ctx); }
    const qa = D(this.ao); qa.rad!.value = film ? 0.42 : 0.55; qa.scale!.value = cam.projectionMatrix.elements[5]! * 0.5; this.quad.draw(r, this.ao, T.ao);
    const qc = D(this.comp); qc.t!.value = T.main.texture; qc.ao!.value = T.ao.texture; qc.clay!.value = film ? 0 : 1; qc.fog!.value = env.fog; qc.haze!.value = env.haze; qc.time!.value = t; qc.camP!.value.copy(cam.position); if (film) { qc.fogCol!.value.set(env.skyBottom).multiplyScalar(0.55 + env.ambient * 0.3); } else qc.fogCol!.value.setRGB(0.19, 0.19, 0.19);
    let n = 0; if (film) for (const l of this.lights) { if (l.l.kind === 'sun' || n >= MAXL) continue; const isP = l.l.kind === 'point'; qc.lp!.value[n].copy(l.obj.position); qc.ld!.value[n].set(l.l.tx - l.l.x, l.l.ty - l.l.y, l.l.tz - l.l.z).normalize(); qc.lc!.value[n].copy(l.col).multiplyScalar(l.l.intensity * (isP ? 0.55 : l.l.kind === 'soft' ? 0.25 : 1)); const a = THREE.MathUtils.degToRad(Math.min(l.l.cone, 160)) / 2; qc.lk!.value[n].set(isP ? -2 : Math.cos(a), Math.cos(a * (l.l.kind === 'soft' ? 0.1 : 0.55))); n++; } qc.nl!.value = n; this.quad.draw(r, this.comp, T.a); let src = T.a;
    if (film && !o.free) { const g = gate(sensor, w.aspect); const f = cs.focal; const qd = D(this.dof); qd.t!.value = T.a.texture; qd.focus!.value = cs.focus; qd.A!.value = ((f * f) / cs.tstop / Math.max(cs.focus * 1000 - f, 50) / g.h) * 0.5; qd.ovalX!.value = sensor.squeeze > 1 ? 0.56 : 1; qd.maxR!.value = (o.fast ? 0.018 : 0.028) * H; qd.step1!.value = Math.max(0.7, (H / 720) * (o.fast ? 2.1 : 1.35)); this.quad.draw(r, this.dof, T.b); src = T.b; }
    const qv = this.dev.uniforms; if (film) { const p = this.pyr.build(r, src.texture, W, H); qv.b1!.value = p.small; qv.b2!.value = p.large; } qv.t!.value = src.texture; qv.ev!.value = env.exposure; qv.clay!.value = film ? 0 : 1;
    if (film && o.grade !== undefined) { this.quad.draw(r, this.dev, T.ldr); this.grader.render(T.ldr.texture, o.grade ?? defaultGrade(), { w: W, h: H, time: t, lut: o.lut, split: o.split }); } else this.quad.draw(r, this.dev, null);
    if (o.pass === 'skeleton' && ctx) { this.out(info, ctx); drawPose(ctx, people, info, ctx.canvas.width, ctx.canvas.height, 0.92); return info; } return this.out(info, ctx);
  }
  private out(info: FrameInfo, ctx?: CanvasRenderingContext2D) { this.renderer.setRenderTarget(null); if (ctx) ctx.drawImage(this.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height); return info; }
  private maskMats = new Map<string, THREE.MeshBasicMaterial>();
  private maskPass(s: Shot, w: World, info: FrameInfo, ctx?: CanvasRenderingContext2D): FrameInfo {
    const r = this.renderer; r.setRenderTarget(null); r.setClearColor(0x000000, 1); const keep: [THREE.Mesh, THREE.Material | THREE.Material[]][] = []; const black = this.mm('#000000'); const flat = (m: THREE.Mesh, x: THREE.Material) => { keep.push([m, m.material]); m.material = x; }; flat(this.ground, black); for (const n of this.props.values()) for (const m of n.clay) flat(m, black);
    for (const a of s.actors) { const c = w.cast.find((x) => x.id === a.characterId), e = this.rigs.get(a.characterId); if (c && e) flat(e.rig.clay, this.mm(c.tape)); } r.outputColorSpace = THREE.SRGBColorSpace; r.clear(); r.render(this.scene, this.cam); for (const [m, x] of keep) m.material = x; return this.out(info, ctx);
  }
  private mm(c: string) { let m = this.maskMats.get(c); if (!m) { m = new THREE.MeshBasicMaterial({ color: c }); this.maskMats.set(c, m); } return m; }
  /** Tashqi tasvir yoki videoni (dubl) rang monitoridan o'tkazadi */
  gradeImage(tex: THREE.Texture, g: Grade, o: { w: number; h: number; time: number; lut?: Lut3 | null; split?: number }, ctx?: CanvasRenderingContext2D) { if (this.renderer.domElement.width !== o.w || this.renderer.domElement.height !== o.h) this.renderer.setSize(o.w, o.h, false); this.grader.render(tex, g, o); if (ctx) ctx.drawImage(this.canvas, 0, 0, ctx.canvas.width, ctx.canvas.height); }
  headWorld(id: string): Vec3 | null { const e = this.rigs.get(id); if (!e) return null; e.rig.bones[B.head]!.getWorldPosition(v); return [v.x, v.y, v.z]; }
  project(info: FrameInfo, p: Vec3): { x: number; y: number; z: number } { v.set(...p).applyMatrix4(info.view); const z = -v.z; v.applyMatrix4(info.proj); return { x: v.x * 0.5 + 0.5, y: 0.5 - v.y * 0.5, z }; }
  /** Ekran nuqtasi (0..1) ostidagi yer koordinatasi */
  ground01(info: FrameInfo, x: number, y: number, plane = 0): Vec3 | null { m4.copy(info.proj).multiply(info.view).invert(); const a = new THREE.Vector3(x * 2 - 1, 1 - y * 2, -1).applyMatrix4(m4), b = new THREE.Vector3(x * 2 - 1, 1 - y * 2, 1).applyMatrix4(m4); const d = b.sub(a); if (Math.abs(d.y) < 1e-5) return null; const k = (plane - a.y) / d.y; if (k < 0) return null; a.addScaledVector(d, k); return Math.hypot(a.x, a.z) > 150 ? null : [a.x, plane, a.z]; }
}
let one: Engine | null = null;
export function engine(): Engine { return (one ??= new Engine()); }
export function webglOk(): boolean { try { const c = document.createElement('canvas'); return Boolean(c.getContext('webgl2')); } catch { return false; } }
