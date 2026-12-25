// Shapes of trees and undergrowth, built from trunks and cards with leaves or needles
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { M, tex, withGI } from './core.js';
import { rng, lathe, build } from './geo.js';
import { groundAt } from './land.js';

const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);
/** GLSL: needs a vec3 wp (world position) and uTime, gives vec2 wd (wind sway). */
export const WIND = `float wt=uTime; vec2 wd=vec2(sin(wt*1.3+wp.x*.35+wp.z*.2),cos(wt*1.05+wp.z*.4));
wd=wd*.5+.35*vec2(sin(wt*3.1+wp.x*1.7),sin(wt*2.7+wp.z*1.9));`;

/** Bent rectangles with free normals: list of {m, w, h, n0(position), bend}; facet: how much each card's own normal shows. */
export function cards(list, uv0, facet = 0.45) {
  const P = [], N = [], U = [], I = [];
  for (const { m, w, h, n0, bend = 0 } of list) {
    const o = P.length / 3, own = V(m.elements[8], m.elements[9], m.elements[10]).normalize().multiplyScalar(facet);
    for (const [x, y] of [[0, 0], [1, 0], [0, 0.5], [1, 0.5], [0, 1], [1, 1]]) {
      const v = V((x - 0.5) * w, y * h, bend * 4 * y * (1 - y) * h * 0.2 + (x - 0.5) ** 2 * bend * 0.3).applyMatrix4(m), n = n0(v).add(own).normalize();
      P.push(v.x, v.y, v.z); N.push(n.x, n.y, n.z); U.push(...uv0(x, y));
    }
    I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4);
  }
  return build(P, N, U, I);
}
export function limb(a, b, r0, r1, sides = 7) {
  const d = b.clone().sub(a), l = d.length(), g = lathe([[r0, 0], [r1, l]], sides, 0, PI * 2, 1, 1), u = g.attributes.uv, p = g.attributes.position;
  for (let i = 0; i < u.count; i++) u.setXY(i, Math.atan2(p.getZ(i), p.getX(i)) / PI, p.getY(i) * 0.4);
  return g.applyMatrix4(new THREE.Matrix4().compose(a, new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), d.normalize()), V(1, 1, 1)));
}
const turned = (x, y, z) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(x, y, z, 'YXZ'));

/* ---------- species; `fine` 1 is for a tree right next to you, less for one further away ---------- */
function birch(H, seed, fine) {
  const q = rng(seed), wood = [], leaf = [], bend = V((q() - 0.5) * 1.1, 0, (q() - 0.5) * 1.1), at = t => V(bend.x * t * t, H * t, bend.z * t * t), R = H * 0.0125;
  const n = fine > 0.6 ? 7 : 3; for (let i = 0; i < n; i++) wood.push(limb(at(i / n), at((i + 1) / n), R * (1 - i / (n + 0.6)), R * (1 - (i + 1) / (n + 0.6)), fine > 0.6 ? 8 : 5));
  const heart = at(0.62), normal = v => v.clone().sub(heart).multiply(V(1, 0.55, 1)).normalize().add(V(0, 0.35, 0)).normalize(), B = Math.round(44 * (0.35 + 0.65 * fine)), k = fine > 0.6 ? 5 : 3, big = fine > 0.6 ? 1 : 1.55;
  for (let i = 0; i < B; i++) {
    const t = 0.24 + 0.75 * (i / B), a = i * 2.4 + q(), L = H * 0.22 * Math.sin(Math.min(1, (1.06 - t) * 1.7) * PI / 2) * (0.7 + 0.5 * q()), a0 = at(t), e = a0.clone().add(V(Math.cos(a) * L, L * 0.55, Math.sin(a) * L));
    if (fine > 0.6 || i % 2) wood.push(limb(a0, e, 0.028 * (1.1 - t) + 0.006, 0.006, 4));
    for (let j = 0; j < k; j++) {
      const s = 0.35 + 0.72 * (j + q()) / k, c = a0.clone().lerp(e, s).add(V((q() - 0.5) * 0.4, (q() - 0.1) * 0.5, (q() - 0.5) * 0.4)), sz = (0.95 + 0.5 * q()) * big * (0.75 + 0.35 * Math.sin(t * PI));
      leaf.push({ m: turned(PI * (0.66 + 0.32 * q()), a + (q() - 0.5) * 2.2, (q() - 0.5) * 0.9).setPosition(c), w: sz, h: sz * 1.15, n0: normal, bend: q() - 0.5 }); // sprays hang down
    }
  }
  return [mergeGeometries(wood), cards(leaf, (x, y) => [x, y])];
}
function spruce(H, seed, fine) {
  const q = rng(seed), leaf = [], normal = v => V(v.x, 0.5 + 0.25 * Math.hypot(v.x, v.z), v.z).normalize(), layers = Math.round(H * (fine > 0.6 ? 2.4 : 1.15)), wide = fine > 0.6 ? 0.5 : 0.95;
  for (let j = 0; j < layers; j++) {
    const t = j / layers, y = H * (0.06 + 0.92 * t), L = H * 0.2 * (1 - t) ** 0.85 + 0.22, n = t > 0.85 ? 4 : fine > 0.6 ? 6 : 5;
    for (let i = 0; i < n; i++) {
      const a = (i + (j % 2) * 0.5 + q() * 0.5) / n * PI * 2, l = L * (0.75 + 0.42 * q());
      const m = new THREE.Matrix4().makeRotationY(-a).setPosition(0, y, 0).multiply(new THREE.Matrix4().makeRotationZ(-0.3 - 0.22 * (1 - t) + q() * 0.16)).multiply(new THREE.Matrix4().makeRotationX((q() - 0.5) * 0.9)).multiply(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(1, 0, 0), V(0, 1, 0)));
      for (const ro of fine > 0.6 ? [-0.55, 0.55] : [q() < 0.5 ? -0.35 : 0.35]) leaf.push({ m: m.clone().multiply(new THREE.Matrix4().makeRotationY(ro)), w: l * wide, h: l, n0: normal, bend: -0.25 });
    }
  }
  return [limb(V(0, 0, 0), V(0, H, 0), H * 0.0125, 0.015, fine > 0.6 ? 8 : 5), cards(leaf, (x, y) => [y, 1 - x])];
}
function pine(H, seed, fine) {
  const q = rng(seed), wood = [], leaf = [], bend = V((q() - 0.5) * 1.3, 0, (q() - 0.5) * 1.3), at = t => V(bend.x * t * t, H * t, bend.z * t * t), R = H * 0.0125, n = fine > 0.6 ? 6 : 3;
  for (let i = 0; i < n; i++) wood.push(limb(at(i / n), at((i + 1) / n), R * (1 - 0.72 * i / n), R * (1 - 0.72 * (i + 1) / n), fine > 0.6 ? 9 : 5));
  const heart = at(0.76), normal = v => v.clone().sub(heart).multiply(V(1, 0.8, 1)).normalize().add(V(0, 0.5, 0)).normalize(), B = Math.round(26 * (0.45 + 0.55 * fine)), k = fine > 0.6 ? 6 : 4, big = fine > 0.6 ? 1 : 1.35;
  for (let i = 0; i < B; i++) {
    const t = 0.5 + 0.5 * (i / B) ** 0.85, a = i * 2.4 + q() * 1.4, L = H * 0.155 * Math.sin(Math.min(1, (1.1 - t) * 2.1) * PI / 2) * (0.55 + 0.65 * q()), a0 = at(t), e = a0.clone().add(V(Math.cos(a) * L, L * (0.12 + 0.5 * (t - 0.45)), Math.sin(a) * L));
    wood.push(limb(a0, e, 0.05 * (1.15 - t) + 0.012, 0.012, 4));
    for (let j = 0; j < k; j++) {
      const s = 0.55 + 0.55 * (j + q()) / k, c = a0.clone().lerp(e, s).add(V((q() - 0.5) * 0.5, -0.1 + q() * 0.25, (q() - 0.5) * 0.5)), sz = (0.85 + 0.45 * q()) * big;
      leaf.push({ m: turned(0.35 + 0.8 * q(), a + (q() - 0.5) * 2.6, (q() - 0.5) * 0.8).setPosition(c), w: sz * 1.15, h: sz, n0: normal, bend: (q() - 0.5) * 1.4 });
    }
  }
  const g = mergeGeometries(wood), p = g.attributes.position, C = new Float32Array(p.count * 3); // grey bark below, orange above
  for (let i = 0; i < p.count; i++) { const k = THREE.MathUtils.smoothstep(p.getY(i), H * 0.22, H * 0.6); C.set([1 + 0.75 * k, 0.95 + 0.12 * k, 0.9 - 0.25 * k], i * 3); }
  g.setAttribute('color', new THREE.BufferAttribute(C, 3)); return [g, cards(leaf, (x, y) => [x, y])];
}
function fern() {
  const q = rng(6), leaf = [], up = v => V(v.x * 0.4, 1, v.z * 0.4).normalize();
  for (let i = 0; i < 9; i++) { const a = i * 0.7 + q() * 0.3, l = 0.65 + 0.35 * q(); leaf.push({ m: new THREE.Matrix4().makeRotationY(-a).multiply(new THREE.Matrix4().makeRotationZ(0.5 + 0.35 * q())).multiply(new THREE.Matrix4().makeBasis(V(0, 0, -1), V(1, 0, 0), V(0, 1, 0))), w: l * 0.42, h: l, n0: up, bend: 1.3 }); }
  return cards(leaf, (x, y) => [y, 1 - x]);
}
function bush() {
  const q = rng(12), leaf = [], normal = v => v.clone().sub(V(0, 0.5, 0)).normalize().add(V(0, 0.5, 0)).normalize();
  for (let i = 0; i < 20; i++) { const a = q() * 6.28, t = q(), d = 0.45 * Math.sqrt(q()); leaf.push({ m: turned((q() - 0.5) * 1.3, a, (q() - 0.5)).setPosition(Math.cos(a) * d, t * 0.55 - 0.05, Math.sin(a) * d), w: 0.85, h: 0.9, n0: normal, bend: q() - 0.5 }); }
  return cards(leaf, (x, y) => [x, y]);
}
function rock() {
  const g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position, q = rng(5), f = [1, 2, 3].map(() => V(q() * 4 - 2, q() * 4 - 2, q() * 4 - 2));
  for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i), k = 1 + 0.16 * Math.sin(v.dot(f[0]) * 1.7) + 0.09 * Math.sin(v.dot(f[1]) * 3 + 1); p.setXYZ(i, v.x * k, v.y * k * 0.62, v.z * k * 0.86); }
  const u = g.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, (p.getX(i) + p.getZ(i) * 0.6) * 0.7, (p.getY(i) + p.getZ(i) * 0.4) * 0.7);
  g.computeVertexNormals(); const N = g.attributes.normal; for (let i = 0; i < p.count; i++) { const v = V().fromBufferAttribute(p, i).normalize().lerp(V().fromBufferAttribute(N, i), 0.35).normalize(); N.setXYZ(i, v.x, v.y, v.z); }
  g.setIndex([...Array(p.count).keys()]); return g;
}

/* ---------- materials ---------- */
// fade: x..y where a thing appears, z..w where it goes; both ends dissolve in the same screen pattern as the picture that takes over
// leaf cards seen from afar would melt into smooth blobs; this cuts them into clumps of about two pixels at any distance
export const CLUMPY = `float cell(vec2 p){ return fract(sin(dot(floor(p),vec2(127.1,311.7)))*43758.5); }
float clumpy(vec2 u, float per){ float lod=log2(.55/max(per,1e-5)), l=floor(lod); return mix(cell(u*exp2(l)),cell(u*exp2(l+1.)),lod-l); }`;
export const DISSOLVE = `float grain(vec2 p){ return fract(52.9829189*fract(dot(floor(p),vec2(.06711056,.00583715)))); }`;
const FADE = { vert: ['#include <project_vertex>', '#include <project_vertex>\nvAway=distance(instanceMatrix[3].xz,cameraPosition.xz);'], frag: ['#include <map_fragment>', '#include <map_fragment>\n{ float g=grain(gl_FragCoord.xy); if(vAway>mix(fade.z,fade.w,g)||vAway<mix(fade.x,fade.y,g)) discard; }'] };
/** Leaves that let sunlight through and sway; fade is a shared THREE.Vector4 uniform or nothing. */
export function leafMat(src, tint, fade, glow = 1) {
  return withGI(new THREE.MeshStandardMaterial({ map: src, color: tint, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62 }), { key: 'puu' + !!fade + glow, uniforms: fade ? { fade } : {}, fragPars: CLUMPY + (fade ? `uniform vec4 fade; varying float vAway; ${DISSOLVE}` : ''),
    vert: [['#include <common>', `#include <common>\nuniform float uTime; ${fade ? 'varying float vAway;' : ''}`], ['#include <begin_vertex>', `vec3 transformed=position; vec3 wp=(instanceMatrix*vec4(position,1.)).xyz; ${WIND} transformed.xz+=wd*.035*(uv.y*.7+.3)*min(1.,position.y*.3);`], ...(fade ? [FADE.vert] : [])],
    frag: [...(fade ? [FADE.frag] : []), ['#include <alphatest_fragment>', `float per=max(length(dFdx(vMapUv)),length(dFdy(vMapUv))), cl=clumpy(vMapUv,per), soft=smoothstep(.004,.02,per); if(diffuseColor.a<mix(.42,.2+.72*cl,soft)) discard; diffuseColor.rgb*=mix(1.,.62+.76*cl,soft);`], ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'], ['#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular*=.2; reflectedLight.indirectSpecular*=.35;'], ['#include <opaque_fragment>', `float bk=pow(max(0.,dot(normalize(-(vec4(geometryPosition,0.)*viewMatrix).xyz),-sunDir)),3.); outgoingLight+=diffuseColor.rgb*vec3(1.1,1.2,.5)*bk*${(0.95 * glow).toFixed(2)};\n#include <opaque_fragment>`]] });
}
export const woodMat = (m, fade, colors) => { const o = new THREE.MeshStandardMaterial({ map: m.map, normalMap: m.normalMap, roughness: m.roughness, normalScale: m.normalScale.clone(), vertexColors: !!colors }); return withGI(o, { key: 'runko' + !!colors, uniforms: { fade }, fragPars: `uniform vec4 fade; varying float vAway; ${DISSOLVE}`, vert: [['#include <common>', '#include <common>\nvarying float vAway;'], FADE.vert], frag: [FADE.frag] }); };

/** All tree kinds: {make(fine) -> [wood, leaves], tint, map, wood, r: trunk radius, h}. */
export function treeKinds() {
  const spray = tex('koivunoksa.webp', true, false), needles = tex('kuusi.webp', true, false), tufts = tex('manty.webp', true, false);
  const kind = (f, h, seed, map, tint, wood, glow) => ({ make: fine => f(h, seed, fine), h, r: h * 0.0125, map, tint, wood, glow, colors: f === pine });
  return [[11, 3], [14, 8], [8.5, 14]].map(([h, s]) => kind(birch, h, s, spray, 0xe2ecc0, M.koivu, 1)).concat([[15, 5], [11, 6], [19, 7]].map(([h, s]) => kind(spruce, h, s, needles, 0xc4d2b8, M.kuori, 0.55)), [[17, 4], [14, 9], [20, 11]].map(([h, s]) => kind(pine, h, s, tufts, 0xd6dcc0, M.kuori, 0.6)));
}
export const LOW = { bush, fern, rock };

/** Garden trees of the museum: kind, x, z, size. */
export const GARDEN = [[1, -13.5, 11, 0.9], [0, 12.2, 9.5, 0.95], [2, 14.5, 3.5, 0.9], [0, -15.5, 1.5, 0.9], [1, -4, -12.5, 0.95], [0, 9, -11, 0.9], [2, -11, 22, 1], [0, 13, 24, 0.95], [4, -19, -9, 0.95], [3, 16, -14, 1.05], [1, 10.5, 34, 0.9], [0, -5, 38, 0.95], [1, 24, 6, 0.95], [6, -24, -14, 0.8], [0, -21, 19, 0.85], [2, 27, 38, 1.1], [0, -36, 15.5, 0.9]];
/** Bushes along the walls and in the yard. */
export function gardenBushes(scene) {
  const r = rng(21), list = [];
  for (const [x, z, s] of [[-8.6, 6.1, 1.25], [-6.6, 6.3, 0.95], [-4.2, 6.0, 1.1], [6.9, 6.6, 1.35], [7.2, 2.4, 1.2], [-11.8, -1, 1.4], [-11.4, 3.4, 1.0], [9.8, 14.8, 1.1], [-8.6, 18.2, 1.3]]) for (let i = 0; i < 40; i++) {
    const a = r() * 6.28, t = r(), R1 = s * 0.7 * Math.sqrt(r()), y = 0.02 + t * s * 0.8, c = V(x, s * 0.45, z), p = V(x + Math.cos(a) * R1 * (1 - t * 0.35), y + groundAt(x, z), z + Math.sin(a) * R1 * (1 - t * 0.35));
    list.push({ m: turned((r() - 0.5) * 1.5, a, (r() - 0.5) * 1.2).setPosition(p), w: 0.66 * s, h: 0.74 * s, n0: v => v.clone().sub(c).normalize().add(V(0, 0.5, 0)).normalize(), bend: r() - 0.5 });
  }
  const o = new THREE.InstancedMesh(cards(list, (x, y) => [x, y]), leafMat(tex('lehvat.webp', true, false), 0xa9c48c), 1); o.setMatrixAt(0, new THREE.Matrix4()); o.castShadow = o.receiveShadow = true; o.frustumCulled = false; scene.add(o);
}
