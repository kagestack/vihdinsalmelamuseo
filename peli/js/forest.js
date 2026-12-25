// The forests of the map: real trees near the camera, pictures of trees further off and pictures of whole clumps to the horizon.
// Trees grow from a fixed pattern per 64 m block, so nothing has to be stored or downloaded.
import * as THREE from 'three';
import { K } from './kartta.js';
import { withGI, SUN, M } from './core.js';
import { W, R, GR, grp } from './world.js';
import { rng } from './geo.js';
import { groundAt, roadAt, coverAt, houseNear, waterAt, noise, smooth, HEAD, LAKE, MEADOW, FOREST, YARD, WET, WATER, FIELD } from './land.js';
import { treeKinds, leafMat, woodMat, LOW, GARDEN, DISSOLVE, CLUMPY } from './trees.js';
import { uni } from './ground.js';

const BLOCK = 64, GRID = 16, STEP = BLOCK / GRID, PER = GRID * GRID;
let kinds, NEAR, MID, FAR; // metres: detailed trees, light trees, single pictures

/* ---------- where trees grow ---------- */
const blocks = new Map(), fixed = new Map(), key = (i, j) => i * 10000 + j;
function plant(i, j) {
  const k = key(i, j); let b = blocks.get(k); if (b) return b;
  const r = rng(k + 77), t = [], low = [], x0 = i * BLOCK, z0 = j * BLOCK;
  for (let n = 0; n < PER; n++) {
    const x = x0 + (n % GRID + 0.06 + 0.88 * r()) * STEP, z = z0 + (Math.floor(n / GRID) + 0.06 + 0.88 * r()) * STEP, a = r(), c = r(), d = r(), e = r(), cover = coverAt(x, z); if (cover >= FIELD || cover === WATER) continue;
    const grove = noise(x * 0.021 + 5, z * 0.021), wild = cover === FOREST ? 0.94 : cover === YARD ? 0.055 : cover === WET ? 0.02 : grove > 0.66 ? 0.4 : 0.016; if (a > wild) { if (cover === FOREST || cover === MEADOW && a < 0.05) shrub(low, x, z, cover, d, e); continue; }
    const home = Math.hypot(x, z - 8); if (home < 48) continue; const road = roadAt(x, z), free = road.edge - (road.road ? road.road.kind.hw * 0.75 : 0); if (free < 0.9 + 1.4 * c) { continue; }
    if (cover !== FOREST ? houseNear(x, z) < 4.5 : houseNear(x, z) < 3.2) continue; const y = groundAt(x, z); if (y < waterAt(x, z) + 0.22) continue;
    if (c < 0.3 && cover === FOREST) shrub(low, x + 1.6 * (d - 0.5), z + 1.9, cover, e, c * 3);
    // dry heights carry pine, edges and old yards birch, the rest is spruce
    const dry = noise(x * 0.0061 + 40, z * 0.0061) * 0.75 + 0.35 * smooth(4, 34, y), leafy = noise(x * 0.013 + 90, z * 0.013), open = cover !== FOREST, side = smooth(16, 2, free) * 0.25;
    const birch = open ? 0.62 : 0.05 + 0.75 * smooth(0.55, 0.82, leafy) + side, pine = open ? 0.14 : (1 - birch) * smooth(0.42, 0.66, dry) * 0.92, sp = e < birch ? 0 : e < birch + pine ? 6 : 3;
    const age = 0.72 + 0.34 * noise(x * 0.009, z * 0.009 + 60) - side * 0.5, kind = sp + Math.min(2, Math.floor(d * 3)); t.push(x, y - 0.08, z, age * (0.72 + 0.5 * c) * (a < 0.12 && !open ? 0.42 : 1), kind, a / wild);
  }
  for (const f of fixed.get(k) || []) t.push(...f);
  b = { t: Float32Array.from(t), low: Float32Array.from(low), i, j, gone: null }; blocks.set(k, b); return b;
}
function shrub(low, x, z, cover, a, b) {
  if (roadAt(x, z).edge < 1.2 || houseNear(x, z) < 3 || Math.hypot(x, z - 8) < 45) return; const y = groundAt(x, z); if (y < waterAt(x, z) + 0.2) return;
  const kind = cover === FOREST ? (a < 0.42 ? 1 : a < 0.7 ? 3 : a < 0.86 ? 0 : 2) : a < 0.85 ? 0 : 2; low.push(x, y, z, kind === 3 ? 0.1 + 0.16 * b : kind === 2 ? 0.25 + 0.75 * b * b : 0.7 + 0.7 * b, kind, a * 40);
}

/* ---------- pictures of trees ---------- */
const PW = 256, PH = 512, CLUMPS = [[4, 3, 5, 0, 3], [6, 8, 7, 3], [0, 1, 2, 4, 0]];
const shape = []; // per layer: width and height in metres
function takePictures(renderer, models) {
  const layers = models.length + CLUMPS.length, opt = { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 2 };
  const color = new THREE.WebGLArrayRenderTarget(PW, PH, layers, opt), normal = new THREE.WebGLArrayRenderTarget(PW, PH, layers, opt);
  const big = new THREE.WebGLRenderTarget(PW * 4, PH * 4, { generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter }), cam = new THREE.OrthographicCamera(-1, 1, 1, 0, -40, 40);
  const mk = (what, map, tint, cut, dark) => new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexColors: false, uniforms: { map: { value: map }, tint: { value: new THREE.Color(tint) } }, defines: { CUT: cut ? 1 : 0 },
    vertexShader: `varying vec2 vU; varying vec3 vN, vP; ${dark ? 'attribute vec3 color; varying vec3 vC;' : ''} void main(){ vU=uv; vN=normalize(mat3(modelMatrix)*normal); vP=(modelMatrix*vec4(position,1.)).xyz; ${dark ? 'vC=color;' : ''} gl_Position=projectionMatrix*viewMatrix*vec4(vP,1.); }`,
    fragmentShader: `varying vec2 vU; varying vec3 vN, vP; ${dark ? 'varying vec3 vC;' : ''} uniform sampler2D map; uniform vec3 tint; void main(){ vec4 t=texture2D(map,vU); if(CUT==1&&t.a<.42) discard; ${what === 'color' ? `gl_FragColor=vec4(sqrt(t.rgb*tint${dark ? '*vC' : ''}),1.);` : `vec3 n=normalize(vN); if(CUT==0&&n.z<0.) n=-n; gl_FragColor=vec4(n*.5+.5,1.);`} }` });
  const shrink = new THREE.ShaderMaterial({ uniforms: { map: { value: big.texture } }, depthTest: false, depthWrite: false, blending: THREE.NoBlending, vertexShader: 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }', fragmentShader: 'varying vec2 vU; uniform sampler2D map; void main(){ gl_FragColor=textureLod(map,vU,1.7); }' });
  const quad = new THREE.Scene(); quad.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), shrink)); quad.children[0].frustumCulled = false;
  const before = renderer.getRenderTarget(), cc = renderer.getClearColor(new THREE.Color()), ca = renderer.getClearAlpha(); renderer.setClearColor(0, 0);
  const sets = [...models.map((_, k) => [[k, 0, 0, 1]]), ...CLUMPS.map((c, n) => c.map((k, i) => [k, (i - (c.length - 1) / 2) * 3.3 + Math.sin(i * 7 + n) * 0.7, (i % 2) * 3 - 1.5, 0.82 + 0.16 * Math.cos(i * 5 + n * 2)]))];
  sets.forEach((set, layer) => {
    let w = 0, h = 0; for (const [k, x, , s] of set) for (const g of models[k]) { g.computeBoundingBox(); const b = g.boundingBox; w = Math.max(w, Math.abs(x) + Math.max(-b.min.x, b.max.x) * s); h = Math.max(h, b.max.y * s); }
    w *= 1.02; h *= 1.01; shape[layer] = [w * 2, h]; cam.left = -w; cam.right = w; cam.top = h; cam.bottom = 0; cam.updateProjectionMatrix();
    for (const [what, target] of [['color', color], ['normal', normal]]) {
      const s = new THREE.Scene(); for (const [k, x, z, sc] of set) models[k].forEach((g, leaf) => { const n = kinds[k], o = new THREE.Mesh(g, mk(what, leaf ? n.map : n.wood.map, leaf ? n.tint : 0xffffff, leaf, !leaf && n.colors)); o.position.set(x, 0, z); o.scale.setScalar(sc); o.rotation.y = layer < models.length ? 0 : x; s.add(o); });
      renderer.setRenderTarget(big); renderer.clear(); renderer.render(s, cam); renderer.setRenderTarget(target, layer); renderer.render(quad, cam); s.traverse(o => o.material?.dispose());
    }
  });
  renderer.setRenderTarget(before); renderer.setClearColor(cc, ca); big.dispose(); return { color: color.texture, normal: normal.texture };
}

const BOARD = new THREE.PlaneGeometry(1, 1).translate(0, 0.5, 0);
function boards(count) {
  const g = new THREE.InstancedBufferGeometry(); g.index = BOARD.index; g.setAttribute('position', BOARD.attributes.position); g.setAttribute('normal', BOARD.attributes.normal); g.setAttribute('uv', BOARD.attributes.uv);
  g.setAttribute('iA', new THREE.InstancedBufferAttribute(new Float32Array(count * 4), 4)); g.setAttribute('iB', new THREE.InstancedBufferAttribute(new Float32Array(count * 2), 2)); g.instanceCount = count; return g;
}
const SIZES = () => `const vec2 SIZE[${shape.length}]=vec2[${shape.length}](${shape.map(([w, h]) => `vec2(${w.toFixed(3)},${h.toFixed(3)})`).join(',')});`;
/** Upright pictures that turn to the camera; fade as in trees.js. */
function boardMaterial(pics, fade) {
  return withGI(new THREE.MeshStandardMaterial({ roughness: 0.8, alphaTest: 0.5 }), { key: 'kuvapuu', uniforms: { pic: { value: pics.color }, picN: { value: pics.normal }, fade, cMap: uni.cMap },
    fragPars: `uniform highp sampler2DArray pic, picN; uniform vec4 fade; varying vec3 vA, vR; varying vec2 vQ; varying float vL, vIn, vTone; ${DISSOLVE} ${CLUMPY}`,
    vert: [['#include <common>', `#include <common>\nattribute vec4 iA; attribute vec2 iB; uniform sampler2D cMap; uniform vec4 fade; varying vec3 vA, vR; varying vec2 vQ; varying float vL, vIn, vTone; ${SIZES()}`],
      ['#include <beginnormal_vertex>', 'vec3 objectNormal=vec3(0.,1.,0.);'],
      ['#include <begin_vertex>', `vec2 F=cameraPosition.xz-iA.xz; float away=length(F); F/=max(away,.01); int L=int(iB.x+.5); vec2 z=SIZE[L]*iA.w; float flip=fract(iB.y*7.3)<.5?-1.:1.; vR=vec3(F.y,0.,-F.x); vec3 transformed=iA.xyz+vR*position.x*z.x+vec3(0.,position.y*z.y,0.);
        vQ=vec2(position.x*flip+.5,position.y); vA=vec3(away,flip,position.y); vL=float(L); vTone=iB.y; vIn=textureLod(cMap,(iA.xz-vec2(${HEAD.x0}.,${HEAD.z0}.))/vec2(5000.,3500.),3.6).r; if(iA.w<.01||away>fade.w||away<fade.x) transformed=vec3(0.,-900.,0.);`]],
    frag: [['#include <map_fragment>', `{ float g=grain(gl_FragCoord.xy); if(vA.x>mix(fade.z,fade.w,g)||vA.x<mix(fade.x,fade.y,g)) discard; }
        vec4 tx=texture(pic,vec3(vQ,vL)); float cl=clumpy(vQ*vec2(1.,2.)+vL,max(length(dFdx(vQ)),length(dFdy(vQ)))); diffuseColor.a=step(.1+.72*cl,tx.a); vec3 base=tx.rgb/max(tx.a,.02); base*=base; float young=fract(vTone*3.1);
        diffuseColor.rgb=base*mix(vec3(.82,.9,.86),vec3(1.16,1.1,.92),young)*(.68+.64*cl); float low=smoothstep(.0,.75,vA.z), inside=smoothstep(.55,1.,vIn); diffuseColor.rgb*=mix(1.,.42+.58*low,inside);`],
      ['#include <normal_fragment_maps>', `vec4 tn=texture(picN,vec3(vQ,vL)); vec3 nn=tn.xyz/max(tn.a,.02)*2.-1.; nn.x*=vA.y; vec3 fw=vec3(-vR.z,0.,vR.x); normal=normalize((viewMatrix*vec4(vR*nn.x+vec3(0.,nn.y,0.)+fw*nn.z,0.)).xyz);`],
      ['#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=mix(1.,smoothstep(.12,.8,vA.z),inside*.85); reflectedLight.directSpecular*=.2; reflectedLight.indirectSpecular*=.35;'],
      ['#include <opaque_fragment>', 'float bk=pow(max(0.,dot(normalize(-(vec4(geometryPosition,0.)*viewMatrix).xyz),-sunDir)),3.); outgoingLight+=diffuseColor.rgb*vec3(1.1,1.2,.5)*bk*.55*low;\n#include <opaque_fragment>']] });
}

/* ---------- building it all ---------- */
const nearSets = [], fadeNear = { value: new THREE.Vector4() }, fadeMid = { value: new THREE.Vector4() }, fadeOne = { value: new THREE.Vector4() }, fadeFar = { value: new THREE.Vector4() }, fadeLow = { value: new THREE.Vector4() };
let one, casts, slots, lowSets, pics;
export const forest = { near: 0, single: 0, clumps: 0 };
export async function buildForest(scene, renderer, q) {
  // the pictures are taken with these textures, so they must be there first
  kinds = treeKinds(); await Promise.all(kinds.flatMap(k => [k.map, k.wood.map]).map(t => t.userData.ready));
  [NEAR, MID, FAR] = [[9, 26, 260], [15, 44, 380], [22, 62, 520]][q];
  fadeNear.value.set(-2, -1, NEAR, NEAR + 3); fadeMid.value.set(NEAR, NEAR + 3, MID, MID + 7); fadeOne.value.set(MID, MID + 7, FAR, FAR + 60); fadeFar.value.set(FAR, FAR + 60, 9000, 9500); fadeLow.value.set(-2, -1, MID * 0.75, MID);
  GARDEN.forEach(([k, x, z, s], n) => plantOne(k, x, z, s, n / 17)); K.points.filter(p => p.t === 'tree').forEach((p, n) => { if (Math.hypot(p.p[0], p.p[1]) > 40) plantOne(n % 3, p.p[0], p.p[1], 1, n * 0.13 % 1); });
  const full = kinds.map(k => k.make(1)); pics = takePictures(renderer, full);
  const leaves = fade => kinds.map((k, i) => i % 3 ? null : leafMat(k.map, k.tint, fade, k.glow)), woods = fade => kinds.map((k, i) => i % 3 ? null : woodMat(k.wood, fade, k.colors));
  [[1, fadeNear, 90], [0.4, fadeMid, 420]].forEach(([fine, fade, max]) => { const l = leaves(fade), w = woods(fade); nearSets.push(kinds.map((k, i) => {
    const g = fine === 1 ? full[i] : k.make(fine), s = i - i % 3;
    return [w[s], l[s]].map((m, n) => { const o = new THREE.InstancedMesh(g[n], m, max); o.frustumCulled = false; o.receiveShadow = true; o.count = 0; if (n) o.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(max * 3).fill(1), 3); scene.add(o); return o; }); })); });
  const extra = [[LOW.bush(), leafMat(kinds[0].map, 0xbfd49a, fadeLow)], [LOW.fern(), leafMat(kinds[3].map, 0xffffff, fadeLow, 1.2)], [LOW.rock(), M.kivi], [kinds[4].make(0.4)[1], leafMat(kinds[3].map, 0xd8e4c0, fadeLow, 0.6)]]; extra[1][1].color.setRGB(1.9, 2.3, 0.9);
  lowSets = extra.map(([g, m]) => { const o = new THREE.InstancedMesh(g, m, 700); o.frustumCulled = false; o.receiveShadow = true; o.count = 0; scene.add(o); return o; });
  // single pictures: one big buffer with a slot for every block around the camera
  slots = { n: Math.ceil((FAR + 100) * 2 / BLOCK + 1) ** 2, of: new Map(), free: [] }; for (let i = slots.n - 1; i >= 0; i--) slots.free.push(i);
  one = new THREE.Mesh(boards(slots.n * PER), boardMaterial(pics, fadeOne)); one.frustumCulled = false; scene.add(one);
  buildClumps(scene);
  // shadows: every tree is one card that stands square to the sun, with the tree's own outline
  const cast = boards(2600), hide = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, colorWrite: false, depthWrite: false }), depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, alphaTest: 0.5 }), sx = SUN.x / Math.hypot(SUN.x, SUN.z), sz = SUN.z / Math.hypot(SUN.x, SUN.z);
  depth.onBeforeCompile = s => { s.uniforms.pic = { value: pics.color };
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 iA; attribute vec2 iB; varying vec3 vT; ${SIZES()}`).replace('#include <begin_vertex>', `int L=int(iB.x+.5); vec2 z=SIZE[L]*iA.w; vec3 transformed=iA.xyz+vec3(${sz.toFixed(5)},0.,${(-sx).toFixed(5)})*position.x*z.x+vec3(0.,position.y*z.y,0.); vT=vec3(position.x+.5,position.y,float(L));`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform highp sampler2DArray pic; varying vec3 vT;').replace('#include <map_fragment>', 'if(texture(pic,vT).a<.45) discard;').replace('#include <alphatest_fragment>', ''); };
  casts = new THREE.Mesh(cast, hide); casts.customDepthMaterial = depth; casts.castShadow = true; casts.frustumCulled = false; casts.userData.n = 0; cast.instanceCount = 0; casts.onBeforeShadow = () => { cast.instanceCount = casts.userData.n; }; casts.onAfterShadow = () => { cast.instanceCount = 0; }; scene.add(casts);
}
function plantOne(k, x, z, s, tone) { if (roadAt(x, z).edge < 0.7 || houseNear(x, z) < 2.4 && Math.hypot(x, z) > 20) return; const id = key(Math.floor(x / BLOCK), Math.floor(z / BLOCK)); (fixed.get(id) || fixed.set(id, []).get(id)).push([x, groundAt(x, z) - 0.06, z, s, k, tone]); }
function buildClumps(scene) {
  const S = 9.5, C = 900, cells = new Map(), m = boardMaterial(pics, fadeFar);
  for (let j = 0; j < 3500 / S; j++) for (let i = 0; i < 5000 / S; i++) {
    const h = noise(i * 1.7 + 0.5, j * 1.3 + 0.5), h2 = noise(i * 0.9 + 50.5, j * 1.9 + 7.5), x = HEAD.x0 + (i + 0.15 + 0.7 * h) * S, z = HEAD.z0 + (j + 0.15 + 0.7 * h2) * S, c = coverAt(x, z);
    if (c === FOREST ? false : c === MEADOW ? noise(x * 0.021 + 5, z * 0.021) < 0.64 : c === YARD ? h2 < 0.66 : true) continue;
    const y = groundAt(x, z); if (y < LAKE + 0.4 || roadAt(x, z).edge < 4.5 || houseNear(x, z) < 6) continue;
    const dry = noise(x * 0.0061 + 40, z * 0.0061) * 0.75 + 0.35 * smooth(4, 34, y), leafy = noise(x * 0.013 + 90, z * 0.013) + (c === FOREST ? 0 : 0.4), k = leafy > 0.66 + 0.1 * h2 ? 2 : dry > 0.5 + 0.14 * h ? 1 : 0, age = 0.72 + 0.34 * noise(x * 0.009, z * 0.009 + 60);
    const id = Math.floor(x / C) + ',' + Math.floor(z / C); (cells.get(id) || cells.set(id, []).get(id)).push(x, y - 0.3, z, age * (0.85 + 0.35 * h), 9 + k, h2);
  }
  for (const l of cells.values()) {
    const n = l.length / 6, g = boards(n), A = g.attributes.iA.array, B = g.attributes.iB.array, box = new THREE.Box3(); for (let i = 0; i < n; i++) { A.set(l.slice(i * 6, i * 6 + 4), i * 4); B[i * 2] = l[i * 6 + 4]; B[i * 2 + 1] = l[i * 6 + 5]; box.expandByPoint(new THREE.Vector3(l[i * 6], l[i * 6 + 1], l[i * 6 + 2])); }
    g.boundingSphere = box.expandByScalar(24).getBoundingSphere(new THREE.Sphere()); const o = new THREE.Mesh(g, m); scene.add(o); forest.clumps += n;
  }
}

/* ---------- every frame ---------- */
const last = new THREE.Vector3(1e9, 0, 0), lastWide = new THREE.Vector3(1e9, 0, 0), m4 = new THREE.Matrix4(), col = new THREE.Color();
export function updateForest(cam) {
  const p = cam.position;
  if (lastWide.distanceTo(p) > 24) { lastWide.copy(p); wide(p); }
  if (last.distanceTo(p) > 2.5 || forest.dirty) { forest.dirty = false; last.copy(p); close(p); }
}
function wide(p) { // fill and free block slots
  const r = FAR + 85, geo = one.geometry, A = geo.attributes.iA, B = geo.attributes.iB, want = new Set();
  for (let j = Math.floor((p.z - r) / BLOCK); j <= Math.floor((p.z + r) / BLOCK); j++) for (let i = Math.floor((p.x - r) / BLOCK); i <= Math.floor((p.x + r) / BLOCK); i++) { const dx = (i + 0.5) * BLOCK - p.x, dz = (j + 0.5) * BLOCK - p.z; if (Math.hypot(dx, dz) < r + 20) want.add(key(i, j)); }
  const put = (n, l) => { const a = A.array, b = B.array, o = n * PER; for (let i = 0; i < PER; i++) { const s = i * 6, on = l && s < l.length; a[(o + i) * 4] = on ? l[s] : 0; a[(o + i) * 4 + 1] = on ? l[s + 1] : 0; a[(o + i) * 4 + 2] = on ? l[s + 2] : 0; a[(o + i) * 4 + 3] = on ? l[s + 3] : 0; b[(o + i) * 2] = on ? l[s + 4] : 0; b[(o + i) * 2 + 1] = on ? l[s + 5] : 0; } A.addUpdateRange(o * 4, PER * 4); B.addUpdateRange(o * 2, PER * 2); A.needsUpdate = B.needsUpdate = true; };
  for (const [k, n] of slots.of) if (!want.has(k)) { slots.of.delete(k); slots.free.push(n); put(n, null); }
  for (const k of want) if (!slots.of.has(k) && slots.free.length) { const j = ((k % 10000) + 15000) % 10000 - 5000, i = Math.round((k - j) / 10000), b = plant(i, j), n = slots.free.pop(); slots.of.set(k, n); put(n, b.t); }
  if (blocks.size > 900) for (const [k, b] of blocks) if (!want.has(k) && !b.gone) { blocks.delete(k); if (blocks.size < 700) break; }
}
/** Visit the plants of all blocks within r of a point. */
function around(x, z, r, what, f) { for (let j = Math.floor((z - r) / BLOCK); j <= Math.floor((z + r) / BLOCK); j++) for (let i = Math.floor((x - r) / BLOCK); i <= Math.floor((x + r) / BLOCK); i++) { const b = plant(i, j), l = b[what]; for (let n = 0; n < l.length; n += 6) { const d = Math.hypot(l[n] - x, l[n + 2] - z); if (d < r && !(b.gone && what === 't' && b.gone.has(n))) f(l, n, d, b); } } }
function close(p) {
  for (const set of nearSets) for (const pair of set) for (const o of pair) o.count = 0; for (const o of lowSets) o.count = 0;
  const A = casts.geometry.attributes.iA, B = casts.geometry.attributes.iB; let c = 0; const reach = MID + 40;
  const place = (o, l, n, turn) => { if (o.count >= o.instanceMatrix.count) return; const a = l[n + 5] * 39, s = l[n + 3], cs = Math.cos(a) * s, sn = Math.sin(a) * s, e = o.instanceMatrix.array, k = o.count++ * 16; e[k] = cs; e[k + 1] = 0; e[k + 2] = -sn; e[k + 3] = 0; e[k + 4] = 0; e[k + 5] = s; e[k + 6] = 0; e[k + 7] = 0; e[k + 8] = sn; e[k + 9] = 0; e[k + 10] = cs; e[k + 11] = 0; e[k + 12] = l[n]; e[k + 13] = l[n + 1]; e[k + 14] = l[n + 2]; e[k + 15] = 1; return o.count - 1; };
  around(p.x, p.z, reach, 't', (l, n, d) => {
    if (c < 2600) { A.array.set(l.subarray(n, n + 4), c * 4); B.array[c * 2] = l[n + 4]; c++; } if (d > MID + 10) return; const k = l[n + 4], tone = l[n + 5] * 3.1 % 1;
    for (const [set, on] of [[nearSets[0], d < NEAR + 6], [nearSets[1], d > NEAR - 3]]) if (on) { place(set[k][0], l, n); const o = set[k][1], i = place(o, l, n); if (i !== undefined) { col.setRGB(0.86 + 0.26 * tone, 0.92 + 0.14 * tone, 0.9); o.instanceColor.setXYZ(i, col.r, col.g, col.b); } }
  });
  around(p.x, p.z, MID, 'low', (l, n) => place(lowSets[l[n + 4]], l, n));
  casts.userData.n = c; A.needsUpdate = B.needsUpdate = true; forest.near = 0;
  for (const set of nearSets) for (const [w, f] of set) { w.visible = f.visible = w.count > 0; forest.near += w.count; w.instanceMatrix.needsUpdate = f.instanceMatrix.needsUpdate = f.instanceColor.needsUpdate = true; }
  for (const o of lowSets) { o.visible = o.count > 0; o.instanceMatrix.needsUpdate = true; }
}

/* ---------- trunks you can hit ---------- */
const trunks = new Map(), GROUND = grp(GR.STATIC, 0xffff); let lastT = 0;
/** Colliders for the trunks near the given points [{x, z, r}]. */
export function updateTrunks(points) {
  if (W.time - lastT < 0.1) return; lastT = W.time; const keep = new Set();
  for (const p of points) around(p.x, p.z, p.r, 't', (l, n, d, b) => {
    const id = key(b.i, b.j) * 4096 + n; keep.add(id); if (trunks.has(id)) return; const r = Math.max(0.05, kinds[l[n + 4]].r * l[n + 3]);
    trunks.set(id, W.phys.createCollider(R.ColliderDesc.cylinder(2.5, r).setTranslation(l[n], l[n + 1] + 2, l[n + 2]).setFriction(0.5).setCollisionGroups(GROUND)));
  });
  for (const [id, c] of trunks) if (!keep.has(id)) { W.phys.removeCollider(c, false); trunks.delete(id); }
}
