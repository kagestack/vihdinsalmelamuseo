// Renderer, lighting, materials and batched drawing
import * as THREE from 'three';
export const SUN = new THREE.Vector3(-0.52, 0.56, 0.72).normalize();
export const SUN_E = [11.5, 10.2, 8.2]; // sun irradiance
export const G = { x: -12.12, y: -0.15, z: -7.32, v: 0.24, vy: 0.3, nx: 86, ny: 32, nz: 74 }; // voxel grid: walls sit in the middle of a voxel
const skyGLSL = `vec3 skyRadiance(vec3 d, vec3 s){ float t=pow(max(d.y,0.),.45); float h=pow(max(dot(d,s),0.),6.)*.9; return mix(vec3(1.55,1.62,1.62),vec3(.34,.66,1.42),t)+h*vec3(1.1,1.,.8); }`;

/* ---------- light volume ---------- */
export const gi = { a: null, b: null, cur: null, target: null, ready: false, ms: 0, onready: null };
const giU = { giA: { value: null }, giB: { value: null }, giMin: { value: new THREE.Vector3() }, giInv: { value: new THREE.Vector3() }, giRes: { value: new THREE.Vector3() }, sunDir: { value: SUN }, uTime: { value: 0 } };
export const shared = giU;
export function initGI(occ, pal, rays = 72) {
  gi.worker = new Worker(new URL('./gi-worker.js', import.meta.url), { type: 'module' });
  gi.worker.onmessage = ({ data }) => { const { field, dims } = data; gi.ms = data.ms; const n = dims.x * dims.y * dims.z;
    if (!gi.a) { const mk = () => { const t = new THREE.Data3DTexture(new Float32Array(n * 4), dims.x, dims.y, dims.z); t.format = THREE.RGBAFormat; t.type = THREE.FloatType; t.minFilter = t.magFilter = THREE.LinearFilter; t.unpackAlignment = 1; return t; }; gi.a = mk(); gi.b = mk(); gi.cur = field; giU.giA.value = gi.a; giU.giB.value = gi.b; giU.giRes.value.set(dims.x, dims.y, dims.z); giU.giMin.value.set(G.x, G.y, G.z); giU.giInv.value.set(1 / (dims.x * 2 * G.v), 1 / (dims.y * 2 * G.vy), 1 / (dims.z * 2 * G.v)); gi.dims = dims; upload(); }
    gi.target = field; gi.t = 0; gi.ready = true; gi.onready?.(); };
  gi.worker.postMessage({ init: { G, occ: occ.slice(), pal, sun: SUN.toArray(), sunE: SUN_E, rays } }); }
function upload() { const f = gi.cur, a = gi.a.image.data, b = gi.b.image.data; for (let i = 0, n = f.length / 8; i < n; i++) { const p = i * 8, q = i * 4; a[q] = f[p]; a[q + 1] = f[p + 1]; a[q + 2] = f[p + 2]; a[q + 3] = f[p + 3]; b[q] = f[p + 4]; b[q + 1] = f[p + 5]; b[q + 2] = f[p + 6]; b[q + 3] = 1; } gi.a.needsUpdate = gi.b.needsUpdate = true; }
export function updateGI(dt) { if (!gi.target || gi.t >= 1) return; gi.t = Math.min(1, gi.t + dt * 2.5); const k = gi.t >= 1 ? 1 : Math.min(1, dt * 6), c = gi.cur, t = gi.target; if (c !== t) for (let i = 0; i < c.length; i++) c[i] += (t[i] - c[i]) * k; upload(); }
export function giAt(p) { // average light at a point, for the eye adaptation
  if (!gi.cur) return 1; const d = gi.dims, i = Math.floor((p.x - G.x) / (2 * G.v)), j = Math.floor((p.y - G.y) / (2 * G.vy)), k = Math.floor((p.z - G.z) / (2 * G.v)); if (i < 0 || j < 0 || k < 0 || i >= d.x || j >= d.y || k >= d.z) return 1; const q = (i + d.x * (j + d.y * k)) * 8; return gi.cur[q] * 0.3 + gi.cur[q + 1] * 0.55 + gi.cur[q + 2] * 0.15; }

const giPars = `${skyGLSL}
uniform highp sampler3D giA, giB; uniform vec3 giMin, giInv, giRes, sunDir; uniform float uTime;
void giSample(vec3 p, vec3 n, out vec3 E, out float vis){
  vec3 up=skyRadiance(normalize(n+vec3(0.,.35,0.)),sunDir)*.5+skyRadiance(vec3(0.,1.,0.),sunDir)*.5; float hemi=.5+.5*n.y;
  vec3 open=PI*mix(vec3(.34,.42,.17),up*1.02,hemi*.72+.14); E=open; vis=1.;
  vec3 q=(p+n*.42-giMin)*giInv; vec3 e=min(q,1.-q)*giRes; float m=clamp(min(e.x,min(e.y,e.z))*1.2,0.,1.);
  if(m>0. && giRes.x>0.){ vec4 a=texture(giA,q), b=texture(giB,q); vec3 g=PI*a.rgb*max(.34,1.+1.7*dot(b.xyz,n)); E=mix(open,g,m); vis=mix(1.,smoothstep(.02,.62,a.a),m); } }`;
/** Gives a standard material the light volume. opts.world: textures continue over neighbouring wall pieces. */
export function withGI(mat, opts = {}) {
  mat.onBeforeCompile = s => { Object.assign(s.uniforms, giU, opts.uniforms || {});
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + giPars + (opts.fragPars || '')).replace('#include <lights_fragment_maps>', `
      #ifdef RE_IndirectDiffuse
        vec3 gwp=((vec4(geometryPosition,1.)-viewMatrix[3])*viewMatrix).xyz, gwn=normalize((vec4(geometryNormal,0.)*viewMatrix).xyz), gE; float gV; giSample(gwp,gwn,gE,gV);
        irradiance+=gE;
        #if defined(USE_ENVMAP) && defined(RE_IndirectSpecular)
          vec3 gRf=getIBLRadiance(geometryViewDir,geometryNormal,material.roughness); radiance+=gRf*gV+gE*(${opts.metal ? '.42' : '.24'})*(1.-gV);
          #ifdef USE_CLEARCOAT
            clearcoatRadiance+=getIBLRadiance(geometryViewDir,geometryClearcoatNormal,material.clearcoatRoughness)*gV;
          #endif
        #endif
      #endif`);
    if (opts.frag) for (const [a, b] of opts.frag) s.fragmentShader = s.fragmentShader.replace(a, b);
    if (opts.world || opts.shift) s.vertexShader = s.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_BATCHING
      { mat4 bM=getBatchingMatrix(getIndirectIndex(gl_DrawID)); vec3 bT=bM[3].xyz; vec2 o; ${opts.world === 'v' ? 'o=vec2(bT.y/1.7,dot(bT,bM[0].xyz)/.85+dot(bT,bM[2].xyz)*.37);' : opts.world ? 'float rw=floor(bT.y/.3+.5); o=vec2(dot(bT,bM[0].xyz)/1.7+fract(sin(rw*12.98+floor(dot(bT,bM[2].xyz)*2.)*3.1)*43758.5),rw*.37);' : 'float id=getIndirectIndex(gl_DrawID); o=fract(sin(id*vec2(12.9898,78.233))*43758.5453);'}
        vMapUv+=o; 
        #ifdef USE_NORMALMAP
        vNormalMapUv+=o;
        #endif
      }
      #endif`);
    if (opts.vert) for (const [a, b] of opts.vert) s.vertexShader = s.vertexShader.replace(a, b); };
  mat.customProgramCacheKey = () => 'gi' + JSON.stringify([opts.world, opts.shift, opts.metal, opts.key]); return mat; }

/* ---------- textures and materials ---------- */
const mgr = new THREE.LoadingManager(); export const loading = mgr; const TL = new THREE.TextureLoader(mgr), url = n => new URL('../img/' + n, import.meta.url).href;
export function tex(n, srgb = true, rep = true) { let done; const ready = new Promise(r => done = r), t = TL.load(url(n), done, undefined, done); t.userData.ready = ready; if (srgb) t.colorSpace = THREE.SRGBColorSpace; if (rep) t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; return t; }
export const M = {}; const T = {};
export function initMaterials() {
  const pair = n => T[n] || (T[n] = [tex(n + '_c.webp'), tex((n === 'hirsim' ? 'hirsi' : n) + '_n.webp', false)]);
  const std = (n, rough, ns, opts = {}, p = {}) => { const [map, normalMap] = pair(n); return withGI(new THREE.MeshStandardMaterial({ map, normalMap, roughness: rough, normalScale: new THREE.Vector2(ns, ns), ...p }), opts); };
  for (const [k, n, r, s] of [['hirsi', 'hirsi', 0.82, 1.1], ['hirsim', 'hirsim', 0.62, 0.9], ['puna', 'puna', 0.93, 1], ['maali', 'maali', 0.58, 0.8], ['puu', 'puu', 0.66, 0.8], ['lattia', 'lattia', 0.62, 1]]) M[k] = std(n, r, s, { shift: 1 });
  M.hirsiS = std('hirsi', 0.82, 1.1, { world: 'h' }); M.hirsimS = std('hirsim', 0.62, 0.9, { world: 'h' }); M.punaS = std('puna', 0.93, 1, { world: 'v' }); M.maaliS = std('maali', 0.6, 0.8, { world: 'v' });
  for (const k of ['puna', 'punaS']) M[k].color.setRGB(0.56, 0.66, 0.7);
  M.kivi = std('kivi', 0.92, 1.2); M.rappaus = std('rappaus', 0.86, 0.9, { shift: 1 }); M.kangas = std('kangas', 0.95, 0.8, {}, { side: THREE.DoubleSide }); M.koivu = std('koivu', 0.8, 0.8); M.kuori = std('kuori', 0.95, 1.4);
  const plain = (p, o = {}) => withGI(new THREE.MeshStandardMaterial(p), o);
  M.metalli = plain({ metalness: 0.92, roughness: 0.42 }, { metal: 1 }); M.rauta = plain({ metalness: 0.55, roughness: 0.6 }, { metal: 1 }); M.lasite = plain({ roughness: 0.22 }); M.kumi = plain({ roughness: 0.85 }); M.tiili = std('rappaus', 0.88, 0.7, { shift: 1 });
  M.lasi = withGI(new THREE.MeshStandardMaterial({ color: 0x0a100f, roughness: 0.03, metalness: 0, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, envMapIntensity: 1.6 }), { key: 'glass', frag: [['#include <opaque_fragment>', `float fr=pow(1.-abs(dot(normalize(vViewPosition),normal)),4.); diffuseColor.a=clamp(.07+.7*fr+dot(outgoingLight,vec3(.3))*.3,0.,.9);\n#include <opaque_fragment>`]] });
  const pt = tex('taulut.webp', true, false); M.taulu = plain({ map: pt, roughness: 0.55 }); const rug = TL.load(new URL('../../img/rasymatto.webp', import.meta.url).href); rug.colorSpace = THREE.SRGBColorSpace; rug.wrapS = rug.wrapT = THREE.RepeatWrapping; rug.anisotropy = 8; M.matto = withGI(new THREE.MeshStandardMaterial({ map: rug, normalMap: pair('kangas')[1], roughness: 0.97, side: THREE.DoubleSide }));
  const leafTex = tex('lehvat.webp', true, false); M.lehti = withGI(new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.45, side: THREE.DoubleSide, roughness: 0.7 })); M.verho = withGI(new THREE.MeshStandardMaterial({ map: pair('kangas')[0], color: 0xf6f1e6, roughness: 0.95, side: THREE.DoubleSide, emissive: 0xfff2dc, emissiveIntensity: 0.16 })); }

/* ---------- batches: one draw call per material, any number of pieces ---------- */
export class Batch extends THREE.BatchedMesh {
  constructor(name, scene, { inst = 512, verts = 60000, shadow = true } = {}) { super(inst, verts, verts * 2, M[name]); this.name = name; this.castShadow = shadow; this.receiveShadow = true; this.sortObjects = false; this.frustumCulled = false; this.geos = new Map(); this.free = 0; this.vmax = verts; this.imax = verts * 2; this.vuse = this.iuse = 0; scene.add(this); }
  geo(key, make) { let e = this.geos.get(key); if (e) return e.id; const g = make(), v = g.attributes.position.count, i = g.index.count; if (this.vuse + v > this.vmax || this.iuse + i > this.imax) { this.vmax = Math.max(this.vmax * 2, this.vuse + v); this.imax = Math.max(this.imax * 2, this.iuse + i); this.setGeometrySize(this.vmax, this.imax); } this.vuse += v; this.iuse += i; e = { id: this.addGeometry(g) }; this.geos.set(key, e); g.dispose(); return e.id; }
  put(geoId, m, color) { if (this.instanceCount >= this.maxInstanceCount) this.setInstanceCount(this.maxInstanceCount * 2); const id = this.addInstance(geoId); this.setMatrixAt(id, m); this.setColorAt(id, color || WHITE); return id; } }
const WHITE = new THREE.Color(1, 1, 1);
export const B = {}; export function batch(name, scene) { return B[name] || (B[name] = new Batch(name, scene, { shadow: name !== 'lasi' })); }
const cc = new Map(); export function col(h) { if (h === undefined) return WHITE; let c = cc.get(h); if (!c) cc.set(h, c = new THREE.Color(h)); return c; }

/* ---------- sky ---------- */
export function makeSky(scene, renderer) {
  const mk = clouds => new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false, uniforms: { sunDir: giU.sunDir, uTime: giU.uTime }, vertexShader: 'varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }',
    fragmentShader: `varying vec3 vD; uniform vec3 sunDir; uniform float uTime; ${skyGLSL}
    float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); } float ns(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y); }
    float fbm(vec2 p){ float a=.5,s=0.; for(int i=0;i<6;i++){ s+=a*ns(p); p=mat2(1.6,1.2,-1.2,1.6)*p; a*=.5; } return s; }
    void main(){ vec3 d=normalize(vD), c=skyRadiance(d,sunDir); if(d.y<0.) c=mix(c,vec3(.42,.5,.3),smoothstep(0.,-.12,d.y));
      ${clouds ? `if(d.y>.01){ vec2 p=d.xz/(d.y+.12)*1.15+vec2(uTime*.004,0.); float q=fbm(p), q2=fbm(p+sunDir.xz*.18); float a=smoothstep(.50,.74,q)*smoothstep(.01,.16,d.y); vec3 cl=mix(vec3(2.9,2.75,2.55),vec3(1.05,1.15,1.32),smoothstep(.45,.85,q2)); c=mix(c,cl,a*.88); }
      float s=max(dot(d,sunDir),0.); c+=vec3(1.,.9,.7)*(pow(s,350.)*3.+pow(s,5000.)*260.);` : ''}
      gl_FragColor=vec4(c,1.); }` });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mk(true)); dome.frustumCulled = false; dome.renderOrder = -10; dome.scale.setScalar(500); scene.add(dome);
  const s2 = new THREE.Scene(), d2 = new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), mk(true)); s2.add(d2); const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(s2, 0.01, 0.1, 40).texture; pm.dispose(); return dome; }
