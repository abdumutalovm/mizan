import * as THREE from 'three';
import type { Grade } from '../../shared/types.ts';
import { bakeLut, type Lut3 } from '../color/grade.ts';

const VERT = `out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
export const pass = (frag: string, uniforms: Record<string, THREE.IUniform>, o: Partial<THREE.ShaderMaterialParameters> = {}) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERT, fragmentShader: `precision highp float; precision highp sampler3D; in vec2 vUv; out vec4 o;\n${frag}`, uniforms, depthTest: false, depthWrite: false, ...o });
export const u = <T,>(value: T): THREE.IUniform<T> => ({ value });

export class Quad {
  private scene = new THREE.Scene(); private cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); private mesh: THREE.Mesh;
  constructor() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2)); this.mesh = new THREE.Mesh(g); this.mesh.frustumCulled = false; this.scene.add(this.mesh); }
  draw(r: THREE.WebGLRenderer, m: THREE.Material, to: THREE.WebGLRenderTarget | null) { this.mesh.material = m; r.setRenderTarget(to); r.render(this.scene, this.cam); }
}
const half = { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false } as const;
export const rt = (w: number, h: number, o: THREE.RenderTargetOptions = {}) => new THREE.WebGLRenderTarget(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)), { ...half, ...o });

const NOISE = `float ign(vec2 p){ return fract(52.9829189*fract(dot(p, vec2(.06711056,.00583715)))); }
float h21(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }`;

/** Yorug'lik zinasi: kichraytirib-kattalashtirish. Bloom va halation uchun umumiy. */
export class Pyramid {
  private lv: THREE.WebGLRenderTarget[] = []; private w = 0; private h = 0;
  private down = pass(`uniform sampler2D t; uniform vec2 px; uniform float first;
    vec3 s(vec2 d){ vec3 c = texture(t, vUv+d*px).rgb; if(first>.5) c /= 1.+max(c.r,max(c.g,c.b))*.12; return max(c, 0.); }
    void main(){ vec3 c = s(vec2(0))*4. + s(vec2(-1,-1)) + s(vec2(1,-1)) + s(vec2(-1,1)) + s(vec2(1,1)) + (s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.5; o = vec4(c/10., 1.); }`, { t: u<THREE.Texture | null>(null), px: u(new THREE.Vector2()), first: u(0) });
  private up = pass(`uniform sampler2D t; uniform vec2 px; uniform float k; void main(){ vec3 c = texture(t,vUv).rgb*4.; for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ if(x==0&&y==0) continue; c += texture(t, vUv+vec2(x,y)*px).rgb*(x==0||y==0?2.:1.); } o = vec4(c/16.*k, 1.); }`, { t: u<THREE.Texture | null>(null), px: u(new THREE.Vector2()), k: u(1) }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true });
  constructor(private q: Quad) {}
  build(r: THREE.WebGLRenderer, src: THREE.Texture, w: number, h: number): { small: THREE.Texture; large: THREE.Texture } {
    if (w !== this.w || h !== this.h) { this.dispose(); this.w = w; this.h = h; for (let i = 1; i <= 6; i++) this.lv.push(rt(w / 2 ** i, h / 2 ** i)); }
    let s = src, sw = w, sh = h; this.lv.forEach((l, i) => { this.down.uniforms.t!.value = s; this.down.uniforms.px!.value.set(1 / sw, 1 / sh); this.down.uniforms.first!.value = i === 0 ? 1 : 0; this.q.draw(r, this.down, l); s = l.texture; sw = l.width; sh = l.height; });
    const auto = r.autoClear; r.autoClear = false; for (let i = 5; i >= 3; i--) { const a = this.lv[i]!, b = this.lv[i - 1]!; this.up.uniforms.t!.value = a.texture; this.up.uniforms.px!.value.set(1 / a.width, 1 / a.height); this.up.uniforms.k!.value = 0.9; this.q.draw(r, this.up, b); } r.autoClear = auto;
    return { small: this.lv[1]!.texture, large: this.lv[2]!.texture };
  }
  dispose() { this.lv.forEach((l) => l.dispose()); this.lv = []; this.w = 0; }
}

/** Rang monitori: LUT + halation, bloom, vinyet, plyonka doni. Previz kadri va tayyor dubl uchun bir xil. */
export class Grader {
  private pyr: Pyramid; private lutTex: THREE.Data3DTexture | null = null; private lutKey = ''; private mat: THREE.ShaderMaterial;
  constructor(private r: THREE.WebGLRenderer, private q: Quad) {
    this.pyr = new Pyramid(q);
    this.mat = pass(`${NOISE}
      uniform sampler2D t, b1, b2; uniform sampler3D lut; uniform float n, hal, blo, gra, vig, time, flip, split; uniform vec2 res;
      vec3 lin(vec3 c){ return mix(c/12.92, pow((c+.055)/1.055, vec3(2.4)), step(.04045, c)); }
      vec3 enc(vec3 c){ c = max(c, 0.); return mix(c*12.92, 1.055*pow(c, vec3(1./2.4))-.055, step(.0031308, c)); }
      float g3(vec2 p){ return (h21(p)+h21(p+17.3)+h21(p-41.7))*.6667-1.; }
      void main(){ vec2 uv = vec2(vUv.x, flip>.5 ? 1.-vUv.y : vUv.y); vec3 c = lin(texture(t, uv).rgb); vec3 src = c;
        vec3 s1 = lin(texture(b1, uv).rgb), s2 = lin(texture(b2, uv).rgb);
        float h1 = smoothstep(.22, .95, max(s1.r, max(s1.g, s1.b))), h2 = smoothstep(.16, .9, max(s2.r, max(s2.g, s2.b))); float self = dot(c, vec3(.333));
        c += (vec3(1., .2, .035)*h1*.34 + vec3(1., .12, .02)*h2*.18)*hal*(1.-smoothstep(.25, .95, self)); c = mix(c, max(c, s2), blo*.32); c += s2*blo*.05;
        vec2 q = vUv-.5; float a = res.x/res.y; c *= 1.-vig*smoothstep(.3, 1.05, length(q*vec2(min(a,1.9)/1.35, 1.))*1.15)*.82;
        vec3 d = enc(min(c, 1.)); d = texture(lut, d*(n-1.)/n+.5/n).rgb;
        float gs = max(res.y/900., .75); vec2 gp = floor(gl_FragCoord.xy/gs)+floor(time*24.)*vec2(13.7, 7.1); float L = dot(d, vec3(.3,.59,.11)); vec3 gn = vec3(g3(gp), g3(gp+3.1), g3(gp+9.7)); gn = mix(vec3(gn.g), gn, .35); d += gn*gra*.085*(1.-abs(L*2.-.85)*.62)*smoothstep(0., .05, L+.02);
        if(split>0. && vUv.x<split) d = enc(src); d += (h21(gl_FragCoord.xy)-.5)/255.; o = vec4(clamp(d,0.,1.), 1.); }`,
    { t: u<THREE.Texture | null>(null), b1: u<THREE.Texture | null>(null), b2: u<THREE.Texture | null>(null), lut: u<THREE.Data3DTexture | null>(null), n: u(33), hal: u(0), blo: u(0), gra: u(0), vig: u(0), time: u(0), flip: u(0), split: u(0), res: u(new THREE.Vector2()) });
  }
  private setLut(g: Grade, lut: Lut3 | null) {
    const key = JSON.stringify([g.stockId, g.exposure, g.contrast, g.pivot, g.saturation, g.temp, g.tint, g.lift, g.gamma, g.gain, g.fade, g.lutId, g.lutMix, Boolean(lut)]); if (key === this.lutKey) return; this.lutKey = key; const l = bakeLut(g, lut); const n = l.size, d = new Uint16Array(n ** 3 * 4);
    for (let i = 0, j = 0; i < l.data.length; i += 3, j += 4) { d[j] = THREE.DataUtils.toHalfFloat(l.data[i]!); d[j + 1] = THREE.DataUtils.toHalfFloat(l.data[i + 1]!); d[j + 2] = THREE.DataUtils.toHalfFloat(l.data[i + 2]!); d[j + 3] = 15360; }
    this.lutTex?.dispose(); const t = new THREE.Data3DTexture(d, n, n, n); t.type = THREE.HalfFloatType; t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; t.needsUpdate = true; this.lutTex = t;
  }
  /** src sRGB kodlangan tekstura bo'lishi kerak (colorSpace = NoColorSpace). */
  render(src: THREE.Texture, g: Grade, o: { w: number; h: number; time: number; lut?: Lut3 | null; flip?: boolean; split?: number; to?: THREE.WebGLRenderTarget | null }) {
    this.setLut(g, o.lut ?? null); const p = this.pyr.build(this.r, src, Math.min(o.w, 1280), Math.min(o.h, 1280 * (o.h / o.w))); const m = this.mat.uniforms;
    m.t!.value = src; m.b1!.value = p.small; m.b2!.value = p.large; m.lut!.value = this.lutTex; m.hal!.value = g.halation; m.blo!.value = g.bloom; m.gra!.value = g.grain; m.vig!.value = g.vignette; m.time!.value = o.time; m.flip!.value = o.flip ? 1 : 0; m.split!.value = o.split ?? 0; m.res!.value.set(o.w, o.h); this.q.draw(this.r, this.mat, o.to ?? null);
  }
  dispose() { this.pyr.dispose(); this.lutTex?.dispose(); this.mat.dispose(); }
}

/* ---------- Kino render zanjiri ---------- */
const DEPTH = `uniform highp sampler2D dep; uniform mat4 iproj, iview; uniform float near, far; uniform vec2 res;
float zAt(vec2 p){ float d = texture(dep, p).r*2.-1.; return 2.*near*far/(far+near-d*(far-near)); }
vec3 vAt(vec2 p){ vec4 q = iproj*vec4(p*2.-1., texture(dep,p).r*2.-1., 1.); return q.xyz/q.w; }`;
export const depthUniforms = () => ({ dep: u<THREE.Texture | null>(null), iproj: u(new THREE.Matrix4()), iview: u(new THREE.Matrix4()), near: u(0.05), far: u(400), res: u(new THREE.Vector2()) });
export const AO = () => pass(`${NOISE}${DEPTH} uniform float rad, scale;
  void main(){ float z = zAt(vUv); if(z>far*.9){ o = vec4(1.); return; } vec3 p = vAt(vUv); vec2 px = 1./res; vec3 r1 = vAt(vUv+vec2(px.x,0.))-p, r2 = p-vAt(vUv-vec2(px.x,0.)), u1 = vAt(vUv+vec2(0.,px.y))-p, u2 = p-vAt(vUv-vec2(0.,px.y));
    vec3 n = normalize(cross(abs(r1.z)<abs(r2.z)?r1:r2, abs(u1.z)<abs(u2.z)?u1:u2)); float R = min(rad*scale/z, .16), a = ign(gl_FragCoord.xy)*6.2832, occ = 0.;
    for(int i=0;i<12;i++){ float f = (float(i)+.5)/12.; a += 2.39996; vec2 q = vUv+vec2(cos(a), sin(a)*res.x/res.y)*R*sqrt(f); if(q.x<0.||q.y<0.||q.x>1.||q.y>1.) continue; vec3 d = vAt(q)-p; float l = dot(d,d); occ += max(dot(d,n)-.0035*z-.004, 0.)/(l+.02)*smoothstep(rad*rad*2.4, 0., l)*.16; }
    o = vec4(mix(clamp(1.-occ*1.15, 0., 1.), 1., smoothstep(14., 34., z))); }`, { ...depthUniforms(), rad: u(0.5), scale: u(0.5) });
export const MAXL = 8;
/** Yorug'lik konusi (ekvi-burchakli namuna olish), balandlik bo'yicha tuman va AO */
export const COMPOSITE = () => pass(`${NOISE}${DEPTH} uniform sampler2D t, ao, refl; uniform float fog, haze, clay, time; uniform vec3 fogCol, camP; uniform int nl; uniform vec3 lp[${MAXL}], ld[${MAXL}], lc[${MAXL}]; uniform vec2 lk[${MAXL}];
  float n3(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); float a=h21(i.xy+i.z*37.), b=h21(i.xy+vec2(1,0)+i.z*37.), c=h21(i.xy+vec2(0,1)+i.z*37.), d=h21(i.xy+vec2(1,1)+i.z*37.), e=h21(i.xy+(i.z+1.)*37.), g=h21(i.xy+vec2(1,0)+(i.z+1.)*37.), h=h21(i.xy+vec2(0,1)+(i.z+1.)*37.), k=h21(i.xy+vec2(1,1)+(i.z+1.)*37.); return mix(mix(mix(a,b,f.x),mix(c,d,f.x),f.y), mix(mix(e,g,f.x),mix(h,k,f.x),f.y), f.z); }
  void main(){ vec3 c = texture(t, vUv).rgb; vec2 px = 1.5/res; float A = 0., W = 0., z = zAt(vUv); for(int x=-1;x<=1;x++) for(int y=-1;y<=1;y++){ vec2 q = vUv+vec2(x,y)*px; float w = 1./(1.+abs(zAt(q)-z)*8./max(z,.4)); A += texture(ao,q).r*w; W += w; } A /= W; bool sky = z>far*.9;
    if(!sky) c *= mix(1., A, clay>.5 ? .92 : .8); vec3 V = vAt(vUv), wp = (iview*vec4(V,1.)).xyz, rd = normalize(wp-camP); float L = min(length(wp-camP), clay>.5?400.:90.);
    if(clay>.5){ o = vec4(mix(c, fogCol, sky?1.:smoothstep(26., 85., L)), 1.); return; }
    float dens = fog*.075, hz = haze*.05+fog*.03; float k = .22, y0 = camP.y, dy = rd.y; float od = dens*exp(-k*max(y0,0.))*(abs(dy)<1e-3 ? L : (1.-exp(-k*dy*L))/(k*dy)); od = max(od, 0.); if(sky) od = min(od, 1.6); float T = exp(-od); c = c*T + fogCol*(1.-T);
    vec3 S = vec3(0.); float j = fract(ign(gl_FragCoord.xy)*.35 + h21(gl_FragCoord.xy*.731+fract(time)*17.)*.65);
    for(int i=0;i<${MAXL};i++){ if(i>=nl) break; vec3 q = lp[i]-camP; float b = dot(q, rd), D = sqrt(max(dot(q,q)-b*b, 1e-3)); float ta = atan(-b, D), tb = atan(L-b, D); float s = 0.;
      for(int m=0;m<12;m++){ float x = (float(m)+j)/12.; float tt = D*tan(mix(ta,tb,x))+b; vec3 p = camP+rd*tt; vec3 l = normalize(p-lp[i]); float cs = dot(l, ld[i]); float co = lk[i].x<-1.5 ? 1. : smoothstep(lk[i].x, lk[i].y, cs); float sm = .62+.76*n3(p*1.35+vec3(time*.12, -time*.05, time*.07)); s += co*sm*step(0., p.y+.02); }
      S += lc[i]*s/12.*(tb-ta)/D; }
    c += S*hz*.0105; o = vec4(max(c, 0.), 1.); }`, { ...depthUniforms(), t: u<THREE.Texture | null>(null), ao: u<THREE.Texture | null>(null), refl: u<THREE.Texture | null>(null), fog: u(0), haze: u(0), clay: u(0), time: u(0), fogCol: u(new THREE.Color()), camP: u(new THREE.Vector3()), nl: u(0), lp: u(Array.from({ length: MAXL }, () => new THREE.Vector3())), ld: u(Array.from({ length: MAXL }, () => new THREE.Vector3(0, -1, 0))), lc: u(Array.from({ length: MAXL }, () => new THREE.Color())), lk: u(Array.from({ length: MAXL }, () => new THREE.Vector2())) });
/** Linza rezkosti: CoC haqiqiy fokus, diafragma va fokus masofasidan. Anamorfikda bokeh oval. */
export const DOF = () => pass(`${NOISE}${DEPTH} uniform sampler2D t; uniform float A, focus, maxR, ovalX, step1;
  float coc(float z){ return clamp(abs(A*(z-focus)/max(z,.05)), 0., 1.)*1.; }
  void main(){ float z = zAt(vUv); float cR = min(coc(z)*res.y, maxR); vec3 c = texture(t, vUv).rgb; float tot = 1.; float rad = step1*.6, a = ign(gl_FragCoord.xy)*6.2832; 
    for(int i=0;i<150;i++){ if(rad>=maxR) break; a += 2.39996323; vec2 q = vUv+vec2(cos(a)*ovalX, sin(a))*rad/res; float zs = zAt(q); float s = min(coc(zs)*res.y, maxR); if(zs>z) s = min(s, cR*2.); float m = smoothstep(rad-.7, rad+.7, s); vec3 cs = texture(t, q).rgb; cs = min(cs, vec3(24.)); c += mix(c/tot, cs, m); tot += 1.; rad += step1/rad; }
    o = vec4(c/tot, 1.); }`, { ...depthUniforms(), t: u<THREE.Texture | null>(null), A: u(0), focus: u(3), maxR: u(16), ovalX: u(1), step1: u(1.2) });
/** AgX asosidagi neytral ko'rinish: yorug' joylar kesilmasdan oqaradi */
export const DEVELOP = () => pass(`uniform sampler2D t, b1, b2; uniform float ev, clay;
  vec3 agx(vec3 v){ const mat3 m = mat3(.842479062253094,.0423282422610123,.0423756549057051,.0784335999999992,.878468636469772,.0784336,.0792237451477643,.0791661274605434,.879142973793104); v = m*v; v = clamp(log2(max(v,1e-10)), -12.47393, 4.026069); v = (v+12.47393)/16.5; vec3 a = v*v, b = a*a; v = 15.5*b*a-40.14*b*v+31.96*b-6.868*a*v+.4298*a+.1191*v-.00232;
    float l = dot(v, vec3(.2126,.7152,.0722)); v = pow(max(v,0.), vec3(1.16)); v = l+1.22*(v-l); const mat3 im = mat3(1.19687900512017,-.0528968517574562,-.0529716355144438,-.0980208811401368,1.15190312990417,-.0980434501171241,-.0990297440797205,-.0989611768448433,1.15107367264116); return clamp(im*v, 0., 1.); }
  vec3 enc(vec3 c){ return mix(c*12.92, 1.055*pow(max(c,0.), vec3(1./2.4))-.055, step(.0031308, c)); }
  void main(){ vec3 c = texture(t, vUv).rgb; if(clay>.5){ o = vec4(enc(min(c, 1.)), 1.); return; } c = mix(c, texture(b2, vUv).rgb, .028) + texture(b1, vUv).rgb*.008; o = vec4(agx(c*exp2(ev)), 1.); }`, { t: u<THREE.Texture | null>(null), b1: u<THREE.Texture | null>(null), b2: u<THREE.Texture | null>(null), ev: u(0), clay: u(0) });
export const SIGNAL = () => pass(`${DEPTH} uniform sampler2D nrm; uniform int mode; uniform float zn, zf;
  void main(){ float z = zAt(vUv);
    if(mode==0){ float d = z>far*.9 ? 0. : clamp((1./z-1./zf)/(1./zn-1./zf), 0., 1.); o = vec4(vec3(pow(d, .75)), 1.); return; }
    vec2 px = 1.2/res; vec3 n = texture(nrm, vUv).rgb; float e = 0., zz = min(z, 60.); for(int i=0;i<4;i++){ vec2 q = vUv+(i==0?vec2(px.x,0.):i==1?vec2(-px.x,0.):i==2?vec2(0.,px.y):vec2(0.,-px.y)); e += length(texture(nrm,q).rgb-n)*.75; e += smoothstep(.035, .12, abs(min(zAt(q),60.)-zz)/zz)*.8; } o = vec4(vec3(smoothstep(.22, .75, e)), 1.); }`, { ...depthUniforms(), nrm: u<THREE.Texture | null>(null), mode: u(0), zn: u(1), zf: u(20) });
