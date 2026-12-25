// Lakes, the river and the streams. The ground below decides where the shore is; this only lays the surface.
import * as THREE from 'three';
import { withGI } from './core.js';
import { HEAD, LAKE, CELLS, FAR, STREAMS, heights, waterAt, coverAt, FOREST } from './land.js';

const { nx, nz, step, x0: X0, z0: Z0 } = HEAD, X1 = X0 + CELLS.nx * 16, Z1 = Z0 + CELLS.nz * 16, RUN = 0.3; // depth of running water

/** Red: depth 0..4 m under the nearest water body; green: height of ground and trees over the lake, 0..64 m, for reflections. */
function depthMap() {
  const d = new Uint8Array(nx * nz * 2), high = new Float32Array(nx * nz), soft = new Float32Array(nx * nz);
  for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
    const x = X0 + i * step, z = Z0 + j * step; let level = -1e9;
    for (const [a, b] of [[0, 0], [16, 0], [-16, 0], [0, 16], [0, -16]]) { level = waterAt(x + a, z + b); if (level > -1e8) break; }
    d[k * 2] = level > -1e8 ? Math.max(0, Math.min(255, (level - heights[k]) * 51 + 12)) : 0;
    high[k] = Math.max(0, heights[k] - LAKE) + (coverAt(x, z) === FOREST ? 13 : 0);
  }
  for (let k = 0; k < high.length; k++) soft[k] = (high[k] * 2 + (high[k - 1] || 0) + (high[k + 1] || 0) + (high[k - nx] || 0) + (high[k + nx] || 0)) / 6;
  for (let k = 0; k < high.length; k++) d[k * 2 + 1] = Math.min(255, soft[k] * 4);
  const t = new THREE.DataTexture(d, nx, nz, THREE.RGFormat); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
}

/** Tileable normals of small wind waves. */
function waveMap(n = 256) {
  const h = new Float32Array(n * n), d = new Uint8Array(n * n * 4), waves = []; let s = 11; const r = () => (s = s * 16807 % 2147483647) / 2147483647;
  for (let i = 0; i < 46; i++) { const len = 1.5 + 13 * r() ** 1.6, a = (r() - 0.5) * 2.4, kx = Math.round(Math.cos(a) * len), kz = Math.round(Math.sin(a) * len); if (kx || kz) waves.push([kx, kz, r() * 6.28, 1 / Math.hypot(kx, kz) ** 1.25]); }
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) for (const [x, z, p, a] of waves) h[k] += a * Math.sin((x * i + z * j) / n * 2 * Math.PI + p);
  for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const dx = h[j * n + (i + 1) % n] - h[j * n + (i + n - 1) % n], dz = h[(j + 1) % n * n + i] - h[(j + n - 1) % n * n + i]; d[k * 4] = 127.5 - dx * 420; d[k * 4 + 1] = 127.5 - dz * 420; d[k * 4 + 2] = 255; d[k * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, n); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// `run`: depth for streams, or -1 where the map tells it
function surface() {
  const P = [], D = [], I = [], quad = (ax, az, bx, bz, y, deep = -1) => { const o = P.length / 3; P.push(ax, y, az, bx, y, az, ax, y, bz, bx, y, bz); D.push(deep, deep, deep, deep); I.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); };
  const { nx: w, nz: h, id } = CELLS, done = new Uint8Array(id.length);
  for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { // largest free rectangle from each corner
    const k = j * w + i, c = id[k]; if (!c || done[k]) continue; const level = HEAD.levels[c - 1], same = q => id[q] && !done[q] && HEAD.levels[id[q] - 1] === level;
    let a = i; while (a < w && same(j * w + a)) a++; let b = j + 1; for (; b < h; b++) { let ok = true; for (let q = i; q < a && ok; q++) ok = same(b * w + q); if (!ok) break; }
    for (let r = j; r < b; r++) done.fill(1, r * w + i, r * w + a); quad(X0 + i * 16 - 0.05, Z0 + j * 16 - 0.05, X0 + a * 16 + 0.05, Z0 + b * 16 + 0.05, level);
  }
  const far = FAR.step * (FAR.n - 1), xa = FAR.x0, za = FAR.z0, xb = xa + far, zb = za + far; // the lake goes on beyond the map
  quad(xa, za, xb, Z0, LAKE, 4); quad(xa, Z1, xb, zb, LAKE, 4); quad(xa, Z0, X0, Z1, LAKE, 4); quad(X1, Z0, xb, Z1, LAKE, 4);
  for (const p of STREAMS) for (let k = 0; k < p.length; k += 3) {
    const a = Math.max(0, k - 3), b = Math.min(p.length - 3, k + 3), dx = p[b] - p[a], dz = p[b + 2] - p[a + 2], l = Math.hypot(dx, dz) || 1, o = P.length / 3, y = Math.max(p[k + 1] + RUN, LAKE - 0.02), R = 1.6;
    for (const s of [-1, 0, 1]) { P.push(p[k] - dz / l * s * R, y, p[k + 2] + dx / l * s * R); D.push(s ? -0.02 : RUN + 0.1); }
    if (k) for (const s of [0, 1]) { const u = o - 3 + s, v = o + s; I.push(u, u + 1, v, u + 1, v + 1, v); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('run', new THREE.Float32BufferAttribute(D, 1)); g.setIndex(I);
  g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, i) => i % 3 === 1 ? 1 : 0), 3)); return g;
}

export function buildWater(scene) {
  const m = withGI(new THREE.MeshStandardMaterial({ color: 0x0c110c, roughness: 0.09, transparent: true, side: THREE.DoubleSide, depthFunc: THREE.LessDepth }), { key: 'vesi', uniforms: { dMap: { value: depthMap() }, wMap: { value: waveMap() } },
    fragPars: `uniform sampler2D dMap, wMap; varying vec3 vW; varying float vRun; float wDeep, wLand;
      vec2 mapAt(vec2 p){ return texture2D(dMap,((p-vec2(${X0}.,${Z0}.))/${step}.+.5)/vec2(${nx}.,${nz}.)).rg; }`,
    vert: [['#include <common>', '#include <common>\nattribute float run; varying vec3 vW; varying float vRun;'], ['#include <begin_vertex>', 'vec3 transformed=position; vW=position; vRun=run;']],
    frag: [['#include <normal_fragment_maps>', `vec2 P=vW.xz; float off=distance(vW,cameraPosition), px=max(length(dFdx(P)),length(dFdy(P)));
        float calm=smoothstep(.0,.6,texture2D(wMap,P*.0019+uTime*.0007).r); vec2 w=(texture2D(wMap,P*.071+uTime*vec2(.021,.012)).rg+texture2D(wMap,P.yx*.23+uTime*vec2(-.031,.043)).rg+texture2D(wMap,P*.017+uTime*vec2(-.004,.006)).rg*1.4)-1.7+(texture2D(wMap,P*.83+uTime*vec2(.07,-.05)).rg-.5)*.9*smoothstep(26.,4.,off);
        float amp=.14*mix(.35,1.,calm)*(vRun>=0.&&vRun<1.?.6:1.)/(1.+px*.8); vec3 wn=normalize(vec3(w.x*amp,1.,w.y*amp)); normal=normalize((viewMatrix*vec4(wn,0.)).xyz);
        wDeep=vRun>=-.5?vRun:mapAt(P).r*5.-.235; wDeep+=(w.x+w.y)*.025*smoothstep(60.,10.,off);`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=mix(roughness,.3,smoothstep(40.,900.,distance(vW,cameraPosition)));'],
      // what stands on the far shore hides the sky from the reflection
      ['#include <lights_fragment_end>', `vec3 eye=normalize(vW-cameraPosition), up=normalize((vec4(normal,0.)*viewMatrix).xyz), ray=reflect(eye,normalize(mix(vec3(0.,1.,0.),up,.6))); ray.y=max(ray.y,.012); wLand=0.; float far1=vRun>1.?0.:1.;
        for(int i=0;i<7;i++){ float t=9.*pow(2.05,float(i)); vec2 q=vW.xz+ray.xz*t; float h=mapAt(q).g*64.; wLand=max(wLand,smoothstep(-.12,.3,(h-ray.y*t)/(t*.08+2.))*step(3.,h)*far1); }
        radiance=mix(radiance,mix(vec3(.05,.075,.035),fogColor*.55,1.-exp(-off*.0006)),wLand*.92);
        #include <lights_fragment_end>`],
      ['#include <opaque_fragment>', `float F=.02+.98*pow(1.-max(0.,dot(normalize(vViewPosition),normal)),5.), veil=1.-exp(-max(wDeep,0.)*2.1); outgoingLight=reflectedLight.directSpecular*(1.-.85*wLand)+mix(vec3(.082,.092,.05)*(.35+.65*smoothstep(0.,1.5,wDeep)),radiance*1.02,F);
        float edge=smoothstep(-.02,.05,wDeep); diffuseColor.a=edge*max(F,mix(.12,1.,veil)); \n#include <opaque_fragment>`]] });
  const o = new THREE.Mesh(surface(), m); o.frustumCulled = false; o.renderOrder = 1; o.receiveShadow = true; scene.add(o); return o;
}

/** Hills around the map: the same forest seen through haze. */
export function hillMaterial() {
  return withGI(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 1 }), { key: 'kaukana', fragPars: 'varying vec3 vW; float hh(vec2 p){ return fract(sin(dot(p,vec2(12.98,78.23)))*43758.5); } float hv(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(hh(i),hh(i+vec2(1,0)),f.x),mix(hh(i+vec2(0,1)),hh(i+vec2(1,1)),f.x),f.y); }',
    vert: [['#include <common>', '#include <common>\nvarying vec3 vW;'], ['#include <begin_vertex>', 'vec3 transformed=position; vW=position;']],
    frag: [['#include <map_fragment>', `float a=hv(vW.xz*.0042)*.7+hv(vW.xz*.017)*.3, t=hv(vW.xz*.16), s=hv(vW.xz*.05+vW.y*.2); vec3 wood=mix(vec3(.022,.044,.02),vec3(.06,.092,.028),s)*(.6+.8*t), open=mix(vec3(.2,.23,.07),vec3(.34,.31,.13),hv(vW.xz*.006+9.)); diffuseColor.rgb=mix(wood,open,smoothstep(.66,.7,a));`]] });
}
