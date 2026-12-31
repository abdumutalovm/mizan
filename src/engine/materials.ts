import * as THREE from 'three';
import type { Env } from '../../shared/types.ts';
import type { Surf } from './props.ts';

const KIND: Record<string, number> = { none: 0, plaster: 1, brick: 2, wood: 3, concrete: 4, fabric: 5, asphalt: 6, sand: 7, snow: 8, grass: 9, tile: 10, metal: 11, actor: 12, leaf: 13, bark: 14 };
export const shared = { uRefl: { value: null as THREE.Texture | null }, uReflM: { value: new THREE.Matrix4() }, uWet: { value: 0 }, uTime: { value: 0 }, uRain: { value: 0 } };

/** Dunyo koordinatasidagi shovqin bilan tekis CG yuzani buzadi: bo'rtma, dog', g'isht, taxta, ko'lmak. */
function patch(m: THREE.MeshStandardMaterial, kind: string, o: { ground?: boolean; local?: boolean } = {}) {
  const k = KIND[kind] ?? 0; m.customProgramCacheKey = () => `mz${k}${o.ground ? 'g' : ''}${o.local ? 'l' : ''}`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shared);
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nvarying vec3 vWp; varying vec3 vWn; varying float vRg;${k === 12 ? '\nattribute float aRgh;' : ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>\nvWp = ${o.local ? 'position' : '(modelMatrix*vec4(transformed,1.)).xyz'}; vWn = ${o.local ? 'normal' : 'normalize(mat3(modelMatrix)*normal)'}; vRg = ${k === 12 ? 'aRgh' : '0.'};`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vWp; varying vec3 vWn; varying float vRg; uniform sampler2D uRefl; uniform mat4 uReflM; uniform float uWet, uTime, uRain;
      float mh(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p, p.yxz+33.33); return fract((p.x+p.y)*p.z); }
      float mn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(mh(i),mh(i+vec3(1,0,0)),f.x),mix(mh(i+vec3(0,1,0)),mh(i+vec3(1,1,0)),f.x),f.y),mix(mix(mh(i+vec3(0,0,1)),mh(i+vec3(1,0,1)),f.x),mix(mh(i+vec3(0,1,1)),mh(i+vec3(1,1,1)),f.x),f.y),f.z); }
      float mf(vec3 p){ return mn(p)*.5+mn(p*2.03+7.)*.27+mn(p*4.1+3.)*.15+mn(p*8.2+11.)*.08; }
      vec2 muv(){ vec3 a = abs(vWn); return a.y>.6 ? vWp.xz : a.x>a.z ? vWp.zy : vWp.xy; }
      float gKeep(float f){ return 1.-smoothstep(.25, .9, f*length(fwidth(vWp))); }
      float mBrick(out float id){ vec2 q = muv()/vec2(.25,.075); q.x += .5*mod(floor(q.y),2.); vec2 i = floor(q), f = fract(q); id = mh(vec3(i, 3.)); vec2 e = min(f, 1.-f)*vec2(.25,.075); return smoothstep(.003, .009, min(e.x, e.y)); }
      float mHeight(){ vec3 p = vWp;
        ${k === 1 ? 'return mf(p*2.2)*.012 + mn(p*70.)*.0007*gKeep(70.);' : k === 2 ? 'float id; float b = mBrick(id); return b*.009 + mf(p*30.)*.003*gKeep(30.);' : k === 3 ? 'vec3 a = abs(vWn); vec2 q = muv(); return mn(vec3(q.x*3., q.y*90., 1.))*.0011*gKeep(90.) + mf(p*3.)*.002;' : k === 4 ? 'return mf(p*5.)*.007 + mn(p*90.)*.0011*gKeep(90.);' : k === 5 ? 'return (mn(p*420.)*.0011)*gKeep(420.) + mf(p*9.)*.006;' : k === 6 ? 'return mn(p*150.)*.0024*gKeep(150.) + mn(p*46.)*.0014*gKeep(46.) + mf(p*1.1)*.02;' : k === 7 ? 'return sin(p.x*9.+mf(p*.7)*14.)*.006*gKeep(9.) + mf(p*3.)*.03 + mn(p*200.)*.0008*gKeep(200.);' : k === 8 ? 'return mf(p*1.6)*.09 + mn(p*60.)*.0013*gKeep(60.);' : k === 9 ? 'return mn(p*vec3(130.,20.,130.))*.012*gKeep(130.) + mf(p*2.)*.06;' : k === 10 ? 'vec2 f = fract(muv()/.3); vec2 e = min(f,1.-f)*.3; return smoothstep(.0015,.004,min(e.x,e.y))*.004 + mf(p*1.5)*.004;' : k === 11 ? 'return mf(p*7.)*.0022;' : k === 12 ? 'float cl = smoothstep(.7,.8,vRg); return cl*(mn(p*520.)*.0009*gKeep(520.) + mf(p*vec3(13.,7.,13.))*.0075) + (1.-cl)*(mn(p*620.)*.00032*gKeep(620.)+mf(p*46.)*.0006) + (vRg>.55&&vRg<.65 ? mn(p*vec3(300.,24.,300.))*.0024*gKeep(300.) : 0.);' : k === 13 ? 'return mn(p*22.)*.055*gKeep(22.) + mn(p*55.)*.03*gKeep(55.);' : k === 14 ? 'return mn(p*vec3(38.,5.,38.))*.02;' : 'return 0.;'}
      }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        ${k === 0 ? '' : `float mst = mf(vWp*${k === 12 ? '6.' : '.8'}); float fine = mf(vWp*${k === 12 ? '40.' : '9.'}); diffuseColor.rgb *= mix(${k === 12 ? '.92, 1.07' : k === 11 ? '.74, 1.14' : '.7, 1.2'}, mst*.62+fine*.38);`}
        ${k === 2 ? 'float bid; float mort = mBrick(bid); diffuseColor.rgb = mix(vec3(.21,.195,.175), diffuseColor.rgb*(.62+.7*bid)*mix(vec3(1.),vec3(1.16,.9,.78),bid), mort);' : k === 3 ? 'vec2 wq = muv(); float gr = mn(vec3(wq.x*1.6, wq.y*34., 2.)); diffuseColor.rgb *= .68+.52*gr;' : k === 8 ? 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86,.9,.96), .4);' : k === 9 ? 'diffuseColor.rgb *= .45+1.1*mn(vWp*vec3(90.,10.,90.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.2,.16,.08), smoothstep(.52,.7,mf(vWp*.6))*.55);' : k === 10 ? 'vec2 tf = fract(muv()/.3); vec2 te = min(tf,1.-tf)*.3; diffuseColor.rgb *= mix(.35, .86+.3*mh(vec3(floor(muv()/.3),1.)), smoothstep(.0012,.003,min(te.x,te.y)));' : k === 13 ? 'diffuseColor.rgb *= .35+1.25*mn(vWp*18.);' : k === 1 ? 'diffuseColor.rgb *= 1.-.35*smoothstep(.55,.1,vWp.y)*mf(vWp*3.);' : ''}
        ${o.ground ? 'float pud = smoothstep(.47, .6, mf(vWp*.34+vec3(3.1,0.,8.))+uWet*.13-.05)*step(.01,uWet); diffuseColor.rgb *= mix(1., .42, uWet*(.45+.55*pud));' : ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        ${k === 12 ? 'roughnessFactor = vRg; ' : ''}${k ? 'roughnessFactor = clamp(roughnessFactor*mix(.82, 1.16, mf(vWp*3.7)), .03, 1.);' : ''} ${o.ground ? 'roughnessFactor = mix(roughnessFactor, mix(.38, .035, pud), uWet);' : ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        ${k ? `{ float hh = mHeight(); vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition); float dx = dFdx(hh), dy = dFdy(hh); vec3 R1 = cross(sy, normal), R2 = cross(normal, sx); float det = dot(sx, R1); vec3 g = sign(det)*(dx*R1+dy*R2); float lim = abs(det)+1e-9; vec3 nb = normalize(lim*normal - g*${o.ground ? 'mix(1., .08, pud*uWet)' : '1.'}); normal = normalize(mix(normal, nb, .85)); }` : ''}`)
      .replace('#include <opaque_fragment>', `${o.ground ? `if(uWet>.01){ vec4 rp = uReflM*vec4(vWp,1.); vec2 ru = rp.xy/rp.w; vec3 nW = vec3(mn(vWp*3.+uTime*.2)-.5, 0., mn(vWp*3.+9.-uTime*.2)-.5)*.012*(1.+uRain*2.); float sp = mix(.05, .0045, pud)*(1.-.4*uWet); vec3 rc = vec3(0.); float a0 = mh(vec3(gl_FragCoord.xy,1.))*6.283; for(int i=0;i<10;i++){ float f = (float(i)+.5)/10.; vec2 d = vec2(cos(a0+f*13.)*.35, sin(a0+f*13.))*sqrt(f)*sp; rc += min(texture2D(uRefl, ru+nW.xz+d).rgb, vec3(12.)); } rc /= 10.; float nv = clamp(dot(normalize(vViewPosition), normalize(vNormal)),0.,1.); float fr = .035+.965*pow(1.-nv, 4.6); outgoingLight += rc*fr*uWet*mix(.42, 1., pud); }` : ''}\n#include <opaque_fragment>`);
  };
  return m;
}

const cache = new Map<string, THREE.MeshStandardMaterial>();
const make = (key: string, f: () => THREE.MeshStandardMaterial) => { let m = cache.get(key); if (!m) { m = f(); cache.set(key, m); } return m; };
const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);

const shade = (hex: string, f: number) => new THREE.Color(hex).multiplyScalar(f);
export function filmMaterial(surf: Surf, color: string): THREE.Material {
  return make(`f|${surf}|${color}`, () => {
    switch (surf) {
      case 'main': return patch(std({ color, roughness: 0.46, metalness: 0.05 }), 'metal');
      case 'dark': return patch(std({ color: '#15161a', roughness: 0.55, metalness: 0.2 }), 'metal');
      case 'light': return patch(std({ color: '#c9c2b2', roughness: 0.72 }), 'plaster');
      case 'metal': return patch(std({ color: '#5f6466', roughness: 0.42, metalness: 0.75 }), 'metal');
      case 'glass': return std({ color: '#0c1114', roughness: 0.06, metalness: 0.4 });
      case 'wood': return patch(std({ color, roughness: 0.58 }), 'wood');
      case 'fabric': return patch(std({ color, roughness: 0.94 }), 'fabric');
      case 'glow': return std({ color: '#1a130a', emissive: '#ff9f4a', emissiveIntensity: 1.5, roughness: 0.6 });
      case 'glowCool': return std({ color: '#0b1014', emissive: '#9cc6ff', emissiveIntensity: 1.5, roughness: 0.5 });
      case 'brick': return patch(std({ color: '#7c4634', roughness: 0.9 }), 'brick');
      case 'plaster': return patch(std({ color, roughness: 0.92 }), 'plaster');
      case 'concrete': return patch(std({ color, roughness: 0.9 }), 'concrete');
      case 'leaf': return patch(std({ color, roughness: 0.8, side: THREE.DoubleSide }), 'leaf');
      case 'bark': return patch(std({ color: '#3b2e24', roughness: 0.95 }), 'bark');
      case 'rubber': return patch(std({ color: '#121212', roughness: 0.85 }), 'metal');
    }
  });
}
/** Loy: aktyorlar rangli, dekor neytral. Yorug' yuzalar biroz ochroq, shisha to'qroq. */
export function clayMaterial(surf: Surf): THREE.Material {
  const v = surf === 'dark' || surf === 'rubber' || surf === 'glass' ? 0.42 : surf === 'glow' || surf === 'glowCool' || surf === 'light' ? 0.86 : surf === 'metal' ? 0.5 : surf === 'wood' || surf === 'bark' ? 0.58 : 0.66;
  return make(`c|${v}`, () => std({ color: new THREE.Color().setScalar(v * v), roughness: 0.95 }));
}
export const actorFilm = make('actor-film', () => patch(std({ vertexColors: true, roughness: 0.8 }), 'actor', { local: true }));
export const actorClay = make('actor-clay', () => std({ vertexColors: true, roughness: 0.82 }));

const GROUND: Record<Env['groundMat'], [string, number]> = { studio: ['none', 0.92], asphalt: ['asphalt', 0.86], wet: ['asphalt', 0.7], sand: ['sand', 0.98], snow: ['snow', 0.8], wood: ['wood', 0.5], grass: ['grass', 0.95], tile: ['tile', 0.32] };
export const WETNESS: Record<Env['groundMat'], number> = { studio: 0, asphalt: 0, wet: 1, sand: 0, snow: 0, wood: 0.12, grass: 0, tile: 0.34 };
/** Studiya poli fon bilan tutashadi: uzoqda osmon rangiga teng, yorug'lik va soya esa uning ustiga tushadi */
export const groundFilm = (env: Env) => make(`g|${env.groundMat}|${env.ground}|${env.groundMat === 'studio' ? env.skyBottom : ''}`, () => patch(std(env.groundMat === 'studio' ? { color: '#4a4a49', emissive: env.skyBottom, emissiveIntensity: 1, roughness: 0.9 } : { color: env.ground, roughness: GROUND[env.groundMat][1] }), GROUND[env.groundMat][0], { ground: true }));
export const groundClay = make('g-clay', () => std({ color: new THREE.Color().setScalar(0.2), roughness: 1 }));
export { shade };

/** Rang harorati -> chiziqli RGB (Tanner Helland yaqinlashuvi) */
const WB = 4300;
/** Kamera oq balansi 4300K: undan past harorat iliq, baland harorat sovuq ko'rinadi. */
export function lightColor(k: number): THREE.Color { const a = kelvin(k), w = kelvin(WB); a.setRGB(a.r / w.r, a.g / w.g, a.b / Math.max(w.b, 0.05)); return a.multiplyScalar(1 / (0.2126 * a.r + 0.7152 * a.g + 0.0722 * a.b)); }
export function kelvin(k: number): THREE.Color {
  const t = Math.min(Math.max(k, 1500), 15000) / 100; const c = (v: number) => Math.min(Math.max(v, 0), 255) / 255; const r = t <= 66 ? 255 : 329.698727446 * (t - 60) ** -0.1332047592, g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * (t - 60) ** -0.0755148492, b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  return new THREE.Color().setRGB(c(r), c(g), c(b), THREE.SRGBColorSpace);
}
