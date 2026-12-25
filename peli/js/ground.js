// Ground surface: map textures drawn from the real map (cover, crops, roads) and the material that turns them into
// grass, crops, forest floor, gravel and asphalt with road markings.
import * as THREE from 'three';
import { K } from './kartta.js';
import { withGI, tex } from './core.js';
import { ROADS, CROPS, cropOf, HEAD, LAKE } from './land.js';

const PI = Math.PI;
export const uni = { // shared by the ground and everything that grows on it
  cMap: { value: null }, cCrop: { value: null }, cInfo: { value: null }, rMap: { value: null }, rFar: { value: null },
  rNear: { value: new THREE.Vector4(0, 0, 1 / 128, 60) }, rMid: { value: new THREE.Vector4(0, 0, 1 / 512, 250) },
  gA: { value: null }, gN: { value: null }, canopy: { value: 60 } };
const MAP = { x: HEAD.x0, z: HEAD.z0, w: 5000, d: 3500 };

/* ---------- drawing the map from above ---------- */
let renderer;
const flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
function draw(target, layer, objects, clear, alpha) {
  const before = renderer.getRenderTarget(), auto = renderer.autoClear, col = renderer.getClearColor(new THREE.Color()), al = renderer.getClearAlpha();
  renderer.setRenderTarget(target, layer); renderer.autoClear = false; renderer.setClearColor(clear, alpha); renderer.clear(true, true, false);
  for (const o of objects) renderer.render(o, flat);
  renderer.setRenderTarget(before); renderer.autoClear = auto; renderer.setClearColor(col, al);
}
const TOP = `uniform vec4 frame; vec4 top(vec2 p, float depth){ return vec4((p-frame.xy)/frame.zw*2.-1., depth, 1.); }`;
const FRAME = { value: new THREE.Vector4(MAP.x, MAP.z, MAP.w, MAP.d) };

function area(rings, color, alpha) {
  const pts = r => Array.from({ length: r.length / 2 }, (_, i) => new THREE.Vector2(r[i * 2], r[i * 2 + 1]));
  const outer = pts(rings[0]), holes = rings.slice(1).map(pts), all = [outer, ...holes].flat(), P = [], C = [];
  for (const t of THREE.ShapeUtils.triangulateShape(outer, holes)) for (const k of t) { P.push(all[k].x, 0, all[k].y); C.push(...color, alpha); }
  return { P, C };
}
function areas(list) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap(a => a.P), 3)); g.setAttribute('paint', new THREE.Float32BufferAttribute(list.flatMap(a => a.C), 4));
  const m = new THREE.ShaderMaterial({ uniforms: { frame: FRAME }, side: THREE.DoubleSide, depthTest: false, depthWrite: false, blending: THREE.NoBlending,
    vertexShader: `${TOP} attribute vec4 paint; varying vec4 v; void main(){ v=paint; gl_Position=top(position.xz,0.); }`, fragmentShader: 'varying vec4 v; void main(){ gl_FragColor=v; }' });
  const o = new THREE.Mesh(g, m); o.frustumCulled = false; const s = new THREE.Scene(); s.add(o); return s;
}
/** Direction of a field's longest side: the rows run along it. */
function rows(r) { let best = 0, a = 0; for (let i = 0, n = r.length; i < n; i += 2) { const dx = r[(i + 2) % n] - r[i], dz = r[(i + 3) % n] - r[i + 1], l = Math.hypot(dx, dz); if (l > best) { best = l; a = Math.atan2(dz, dx); } } return a; }
function buildCover(q) {
  const mk = (w, h, o) => new THREE.WebGLRenderTarget(w, h, { depthBuffer: false, wrapS: THREE.ClampToEdgeWrapping, wrapT: THREE.ClampToEdgeWrapping, ...o });
  const linear = { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, samples: 4 };
  const cover = mk(2500, 1750, { ...linear, anisotropy: 4 }), crop = mk(1250, 875, linear), info = mk(1250, 875, { magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter });
  const list = []; // red: forest, green: field, blue: wetland, alpha: yards; water keeps none of them
  for (const f of K.forest) list.push(area(f, [1, 0, 0], 0)); for (const f of K.residential) list.push(area(f, [0.12, 0, 0], 1));
  for (const f of K.fields) list.push(area(f, [0, 1, 0], 0)); for (const f of K.wetland) list.push(area(f, [0, 0, 1], 0)); for (const w of K.water) list.push(area(w.r, [0, 0, 0], 0));
  draw(cover, 0, [areas(list)], 0x000000, 0);
  draw(crop, 0, [areas(K.fields.map((f, k) => area(f, CROPS[cropOf[k]].color.map((v, c) => v * (0.9 + 0.2 * ((k * 7 + c) % 5) / 5)), 1)))], new THREE.Color(0.33, 0.33, 0.12), 1);
  draw(info, 0, [areas(K.fields.map((f, k) => { const a = rows(f[0]) * 2; return area(f, [Math.cos(a) * 0.5 + 0.5, Math.sin(a) * 0.5 + 0.5, CROPS[cropOf[k]].tall], cropOf[k] / 8); }))], 0x808000, 0);
  uni.cMap.value = cover.texture; uni.cCrop.value = crop.texture; uni.cInfo.value = info.texture;
}

/* ---------- roads as distance fields ---------- */
// every road is a strip wider than itself that carries: metres to the road's edge, metres from its centre line, marking and dash values
const OUT = 8;
function strips(list) {
  const P = [], A = [], I = [];
  for (const { p, kind, paved, cls } of list) {
    const n = p.length / 3, w = kind.hw + OUT, mark = paved ? kind.stripes || 0 : kind.middle || (kind.trail ? -1 : 0); if (n < 2) continue;
    const dir = k => { const a = Math.max(0, Math.min(n - 2, k)), x = p[a * 3 + 3] - p[a * 3], z = p[a * 3 + 5] - p[a * 3 + 2], l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
    const v = (x, z, lat, dash) => { P.push(x, Math.abs(lat) - kind.hw, z); A.push(Math.abs(lat) - kind.hw, lat, mark, dash); return P.length / 3 - 1; };
    let last = null;
    for (let k = 0; k < n; k++) {
      const a = dir(k - 1), b = dir(k); let nx = -(a[1] + b[1]), nz = a[0] + b[0]; const c = (nx * nx + nz * nz) / 2 || 1; nx /= c; nz /= c; // mitre
      const m = Math.min(1.4, Math.hypot(nx, nz)) / Math.hypot(nx, nz), x = p[k * 3], z = p[k * 3 + 2], d = k % 2, now = [v(x - nx * m * w, z - nz * m * w, -w, d), v(x, z, 0, d), v(x + nx * m * w, z + nz * m * w, w, d)];
      if (last) for (let s = 0; s < 2; s++) I.push(last[s], now[s], last[s + 1], last[s + 1], now[s], now[s + 1]);
      last = now;
    }
    for (const [k, s] of [[0, -1], [n - 1, 1]]) { // round ends
      const [dx, dz] = dir(k ? n - 1 : 0), x = p[k * 3], z = p[k * 3 + 2], c = v(x, z, 0, 1); let prev = -1;
      for (let j = 0; j <= 8; j++) { const a = (j / 8 - 0.5) * PI, e = v(x + (dx * Math.cos(a) * s - dz * Math.sin(a)) * w, z + (dz * Math.cos(a) * s + dx * Math.sin(a)) * w, w, 1); if (prev >= 0) I.push(c, prev, e); prev = e; }
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('road', new THREE.Float32BufferAttribute(A, 4)); g.setIndex(I); return g;
}
const stripMat = (farPass, paved) => new THREE.ShaderMaterial({ uniforms: { frame: FRAME }, side: THREE.DoubleSide, depthTest: !farPass, depthWrite: !farPass, ...(farPass ? { blending: THREE.CustomBlending, blendEquation: THREE.MinEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor } : { blending: THREE.NoBlending }),
  vertexShader: `${TOP} attribute vec4 road; varying vec4 v; void main(){ v=road; gl_Position=top(position.xz,clamp(position.y/20.,-1.,1.)); }`,
  fragmentShader: `varying vec4 v; void main(){ gl_FragColor=${farPass ? (paved ? 'vec4(v.x,8.,8.,8.)' : 'vec4(8.,v.x,v.z<-.5?8.:v.x,8.)') : 'v'}; }` });
let near, scenes;
function buildRoads(q) {
  const half = { type: THREE.HalfFloatType, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, generateMipmaps: false }, size = q ? 1024 : 768;
  near = new THREE.WebGLArrayRenderTarget(size, size, 4, half); near.depthBuffer = true;
  const block = new Map(); // roads cut into 600 m squares so that only those in view are drawn
  for (const r of ROADS) { let from = 0; for (let k = 3; k <= r.p.length; k += 3) { const key = a => Math.floor(r.p[a] / 600) + ',' + Math.floor(r.p[a + 2] / 600); if (k === r.p.length || key(k) !== key(from)) { const id = key(from) + r.paved; (block.get(id) || block.set(id, { paved: r.paved, l: [] }).get(id)).l.push({ ...r, p: r.p.subarray(from, Math.min(r.p.length, k + 3)) }); from = k; } } }
  const mats = [false, true].map(p => stripMat(false, p)), farMats = [false, true].map(p => stripMat(true, p)); scenes = [false, true].map(() => ({ near: new THREE.Scene(), far: new THREE.Scene() }));
  for (const { paved, l } of block.values()) { const g = strips(l); g.computeBoundingBox(); for (const [s, m] of [['near', mats], ['far', farMats]]) { const o = new THREE.Mesh(g, m[+paved]); o.frustumCulled = false; o.userData.box = g.boundingBox; scenes[+paved][s].add(o); } }
  const whole = new THREE.WebGLRenderTarget(1667, 1167, { ...half, depthBuffer: false, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, anisotropy: 4 });
  draw(whole, 0, [scenes[0].far, scenes[1].far], new THREE.Color(8, 8, 8), 1);
  uni.rMap.value = near.texture; uni.rFar.value = whole.texture;
}
/** Redraw the detailed road maps when the camera has moved far enough. */
export function updateRoadMaps(cam, force) {
  [[uni.rNear.value, 128, 7, 0], [uni.rMid.value, 512, 40, 2]].forEach(([u, size, step, layer]) => {
    const x = cam.position.x, z = cam.position.z; if (!force && Math.max(Math.abs(x - u.x), Math.abs(z - u.y)) < step) return;
    const t = size / near.width, h = size / 2; u.x = Math.round(x / t) * t; u.y = Math.round(z / t) * t; u.z = 1 / size; u.w = h - 3 * t;
    const keep = FRAME.value.clone(); FRAME.value.set(u.x - h, u.y - h, size, size);
    for (const paved of [1, 0]) {
      for (const o of scenes[paved].near.children) { const b = o.userData.box; o.visible = b.max.x > u.x - h && b.min.x < u.x + h && b.max.z > u.y - h && b.min.z < u.y + h; }
      draw(near, layer + 1 - paved, [scenes[paved].near], new THREE.Color(8, 0, 0), 1); // the clear colour is multiplied by its alpha
    }
    FRAME.value.copy(keep);
  });
}

/* ---------- photo-like textures in one array ---------- */
const LAYERS = ['nurmi', 'sora', 'asfaltti', 'metsa', 'olki']; // 0 grass, 1 gravel, 2 asphalt, 3 forest floor, 4 straw and soil
async function stack(suffix, size, srgb) {
  const data = new Uint8Array(size * size * 4 * LAYERS.length), c = document.createElement('canvas'); c.width = c.height = size; const x = c.getContext('2d', { willReadFrequently: true });
  for (let i = 0; i < LAYERS.length; i++) {
    const im = new Image(); im.src = new URL(`../img/${LAYERS[i]}${suffix}.webp`, import.meta.url).href; await im.decode(); x.drawImage(im, 0, 0, size, size); data.set(x.getImageData(0, 0, size, size).data, size * size * 4 * i);
  }
  const t = new THREE.DataArrayTexture(data, size, size, LAYERS.length); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; t.needsUpdate = true; return t;
}

/* ---------- the material ---------- */
/** GLSL shared by ground and grass: noise, cover weights with natural edges, and road distances. */
export const COVER = `
uniform sampler2D cMap, cCrop, cInfo, rFar; uniform highp sampler2DArray rMap; uniform vec4 rNear, rMid;
float nh(vec2 p){ p=fract(p*vec2(.1031,.1130)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }
float vn(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); return mix(mix(nh(i),nh(i+vec2(1.,0.)),f.x),mix(nh(i+vec2(0.,1.)),nh(i+vec2(1.,1.)),f.x),f.y); }
vec2 mapUv(vec2 p){ return (p-vec2(${MAP.x}.,${MAP.z}.))/vec2(${MAP.w}.,${MAP.d}.); }
vec4 coverOf(vec2 p){ vec4 c=textureLod(cMap,mapUv(p),0.); float n=(vn(p*.55)-.5)*.5+(vn(p*2.1)-.5)*.22; return smoothstep(vec4(.36),vec4(.64),c+n*step(.02,c)*step(c,vec4(.98))); }
// x: metres outside the edge, y: metres from the centre line, z: markings or middle strip, w: dash phase
void roadsOf(vec2 p, out vec4 hard, out vec4 soft){
  vec2 a=abs(p-rNear.xy), b=abs(p-rMid.xy); float da=max(a.x,a.y)-rNear.w, db=max(b.x,b.y)-rMid.w;
  if(da<0.){ vec2 u=(p-rNear.xy)*rNear.z+.5; hard=textureLod(rMap,vec3(u,0.),0.); soft=textureLod(rMap,vec3(u,1.),0.); }
  else if(db<0.){ vec2 u=(p-rMid.xy)*rMid.z+.5; hard=textureLod(rMap,vec3(u,2.),0.); soft=textureLod(rMap,vec3(u,3.),0.); }
  else { vec4 f=texture2D(rFar,mapUv(p)); hard=vec4(f.r,f.r+3.,0.,1.); soft=vec4(f.g,1.2,0.,1.); }
}`;

const FRAG_MAP = `
vec2 P=vW.xz; float px=max(length(dFdx(P)),length(dFdy(P))), far1=smoothstep(35.,160.,length(vW-cameraPosition));
vec4 cv=coverOf(P), hard, soft; roadsOf(P,hard,soft); float forest=cv.r, field=cv.g*(1.-cv.r), wet=cv.b, yard=cv.a;
float big=vn(P*.018), mid=vn(P*.11), fine=vn(P*.9);
#define TX(i,s) texture(gA,vec3(P*s,float(i))).rgb
// open ground: meadow, mown yards
vec3 g1=TX(0,.435), g2=TX(0,.1), g3=TX(0,.017); vec3 meadow=mix(g1,g2,.45)*mix(vec3(1.),g3*3.2,.45); meadow*=mix(vec3(1.02,1.08,.8),vec3(1.5,1.32,.92),smoothstep(.3,.8,mid*.6+big*.5));
vec3 lawn=mix(g1,g2,.4)*mix(vec3(.92,1.12,.72),vec3(1.12,1.18,.8),mid); vec3 col=mix(meadow,lawn,max(yard,gHome));
float bump=1.; vec4 lay=vec4(1.,0.,0.,0.); // weights of normal layers: grass, gravel, asphalt, forest; straw below
// forest floor
vec3 fl=mix(TX(3,.38),TX(3,.083),.4); fl*=mix(vec3(.9,1.,.8),vec3(1.15,1.02,.85),big); col=mix(col,fl,forest); lay=mix(lay,vec4(0.,0.,0.,1.),forest);
// fields: crop rows, tractor lines every 18 m, lodged patches
float straw=0.;
if(field>.004){ vec4 cr=texture2D(cCrop,mapUv(P)), inf=textureLod(cInfo,mapUv(P),0.); float an=.5*atan(inf.g*2.-1.,inf.r*2.-1.); vec2 rd=vec2(cos(an),sin(an)); float ac=dot(P,vec2(-rd.y,rd.x)), al=dot(P,rd);
  float row=.5+.5*sin(ac*${(2 * PI / 0.25).toFixed(4)}); row=mix(row,.5,smoothstep(.04,.14,px)); float tall=inf.b;
  vec3 st=TX(4,.5)*mix(vec3(1.),TX(4,.09)*2.6,.5); float patchy=vn(P*vec2(.05,.05)+7.)*.6+vn(P*.23)*.4;
  vec3 c=cr.rgb*(.55+.9*dot(st,vec3(.33))*1.6)*(.84+.32*patchy); c=mix(c,c*vec3(.72,.95,.62),smoothstep(.52,.8,patchy)*.55); c*=mix(1.,.72+.5*row,tall<.2?.35:.75);
  float tr=abs(mod(ac+9.,18.)-9.); float ln=smoothstep(.32+px*.5,.14,abs(tr-.95))*(1.-smoothstep(.5,2.,px)*.6); c=mix(c,TX(4,.7)*vec3(.62,.56,.46),ln*(tall<.2?.12:.62));
  if(tall<.2){ float sw=.5+.5*sin(ac*${(2 * PI / 3.1).toFixed(4)}); c*=.88+.24*sw; } // mowing swaths
  col=mix(col,c,field); straw=field; lay*=1.-field; }
// wet ground and shores
float dl=vW.y-gLevel; vec3 mud=TX(1,.5)*vec3(.62,.56,.46), sand=TX(1,.7)*vec3(1.5,1.32,1.02); col=mix(col,mix(col*vec3(.75,.85,.6),mud,.35),wet);
float shore=1.-smoothstep(.18,.62+.3*fine,dl); vec3 sh=mix(sand,mud,smoothstep(.35,.75,mid+.25*wet)); sh*=mix(.42,1.,smoothstep(-.02,.2,dl)); col=mix(col,sh,shore); lay=mix(lay,vec4(0.,1.,0.,0.),shore); straw*=1.-shore;
// gravel roads, tracks and the shoulders of paved roads
float ragged=(fine-.5)*.5+(vn(P*3.7)-.5)*.3, e=soft.x+ragged*(soft.z>.3||soft.z<-.5?1.:.6), w=.1+px;
vec3 s1=TX(1,.5), s2=TX(1,.135); vec3 gr=mix(s1,s2,.4)*vec3(1.16,1.09,.98); float at=abs(soft.y), rut=smoothstep(.42,.1,abs(at-.78)); gr*=1.-.16*rut+.1*smoothstep(.35,.0,at)*(1.-far1)+.07*(mid-.5);
float on=1.-smoothstep(-w,w,e); gr=mix(gr,s1*vec3(.98,.92,.8),smoothstep(-.7,.1,soft.x));
float strip=soft.z>0.?soft.z*smoothstep(.55,.2,at+ragged*.5)*smoothstep(.2,.6,vn(P*.35)*.5+fine*.6):0.; gr=mix(gr,meadow*1.05,strip*.85); // grass between the wheel tracks
if(soft.z<-.5){ gr=mix(col*.8,mix(s1,fl,.5)*vec3(.95,.86,.74),.7); } // foot paths
col=mix(col,gr,on); lay=mix(lay,vec4(strip,1.-strip,0.,0.),on); straw*=1.-on;
float sd=hard.x, sh2=1.-smoothstep(.2,.75,sd+ragged*1.3); vec3 grit=s1*vec3(1.05,1.,.93); col=mix(col,grit,sh2*.85); lay=mix(lay,vec4(0.,1.,0.,0.),sh2*.85); straw*=1.-sh2;
// asphalt: wheel paths, old patches, cracks, edges eaten by grit
float hd=1.-smoothstep(-w*.5,w*.5,sd+ragged*.09*(1.-hard.z)); if(hd>.003){ float al=abs(hard.y); vec3 as=mix(TX(2,.55),TX(2,.12),.4)*vec3(1.3,1.27,1.2); float lane=hard.z>.8?1.9:1.55;
  as*=1.+.12*smoothstep(.8,.2,abs(abs(al-lane)-.72))*(1.-.5*far1)-.10*smoothstep(.3,.0,abs(al-lane)); as*=.9+.2*big+.12*(mid-.5); float patchA=step(.93,vn(floor(P*vec2(.11,.16))*3.7)); as*=1.-.13*patchA*(1.-hard.z);
  float cr=abs(vn(P*.42+vn(P*1.3)*1.1)-.5); as*=1.-.42*smoothstep(.014+px*.02,.0,cr)*(1.-hard.z*.8)*(1.-smoothstep(.02,.09,px)); as=mix(as,grit*.9,smoothstep(-.42,.0,sd+ragged)*.55*(1.-hard.z*.6));
  if(hard.z>.1){ float lw=.06, aa=px*.75+.01; float centre=smoothstep(lw+aa,lw-aa*.5,al)*smoothstep(.30,.26,hard.w); float edge=smoothstep(lw+aa,lw-aa*.5,abs(sd+(hard.z>.8?1.05:.22))); float worn=smoothstep(.12,.42,vn(P*2.3)*.7+vn(P*9.)*.3);
    as=mix(as,vec3(.74,.74,.71),max(centre,edge)*worn*min(1.,.16/(px+.02))*(hard.z>.8?.95:.8)); }
  col=mix(col,as,hd); lay=mix(lay,vec4(0.,0.,1.,0.),hd); straw*=1.-hd; }
// shade under the trees where the shadow maps no longer reach
float inWood=smoothstep(.55,.98,textureLod(cMap,mapUv(P),3.2).r)*(1.-smoothstep(2.,-1.,min(soft.x,sd))*.75); gShade=inWood; gFar=length(vW-cameraPosition);
diffuseColor.rgb=col;`;
const FRAG_NORMAL = `
float nf=1.-smoothstep(25.,90.,gFar); if(nf>.01){ vec3 nn=vec3(0.,0.,0.); vec2 Q=vW.xz;
  #define NX(i,s) (texture(gN,vec3(Q*s,float(i))).xy*2.-1.)
  vec2 t=vec2(0.); if(gLay.x>.02) t+=NX(0,.435)*gLay.x; if(gLay.y>.02) t+=NX(1,.5)*gLay.y*1.1; if(gLay.z>.02) t+=NX(2,.55)*gLay.z*.8; if(gLay.w>.02) t+=NX(3,.38)*gLay.w*1.2; if(gStraw>.02) t+=NX(4,.5)*gStraw;
  vec3 wn=normalize((vec4(normal,0.)*viewMatrix).xyz); wn=normalize(wn+vec3(t.x,0.,-t.y)*nf*.8); normal=normalize((viewMatrix*vec4(wn,0.)).xyz); }`;

export function groundMaterial() {
  const m = withGI(new THREE.MeshStandardMaterial({ roughness: 0.95 }), { key: 'maa2', uniforms: { ...uni, levels: { value: new THREE.Vector4(LAKE, HEAD.levels[3], -545, 805) } },
    fragPars: `${COVER} uniform highp sampler2DArray gA, gN; uniform vec4 levels; uniform float canopy; varying vec3 vW; float gShade, gFar, gStraw, gLevel, gHome; vec4 gLay;`,
    vert: [['#include <common>', '#include <common>\nattribute vec2 coarse; varying vec3 vW;'],
      ['#include <begin_vertex>', `vec3 transformed=position; vec4 w0=modelMatrix*vec4(position,1.); transformed.y+=coarse.x*smoothstep(coarse.y*.78,coarse.y*.98,distance(w0.xz,cameraPosition.xz)); vW=vec3(w0.x,transformed.y,w0.z);`]],
    frag: [['#include <map_fragment>', `gLevel=distance(vW.xz,levels.zw)<620.?levels.y:levels.x; gHome=1.-smoothstep(24.,34.,length(vW.xz-vec2(1.,8.))); ${FRAG_MAP} gLay=lay; gStraw=straw;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=roughness; roughnessFactor=mix(roughnessFactor,.8,gLay.z);'],
      ['#include <normal_fragment_maps>', FRAG_NORMAL],
      ['#include <lights_fragment_end>', `#include <lights_fragment_end>
        { float s=gShade*smoothstep(canopy*.55,canopy*.95,gFar); reflectedLight.directDiffuse*=1.-.78*s; reflectedLight.directSpecular*=1.-.9*s; reflectedLight.indirectDiffuse*=1.-.42*gShade; }`]] });
  return m;
}
export async function buildGroundMaps(r, q) {
  renderer = r; buildCover(q); buildRoads(q);
  [uni.gA.value, uni.gN.value] = await Promise.all([stack('_c', q ? 1024 : 512, true), stack('_n', 512, false)]);
}
