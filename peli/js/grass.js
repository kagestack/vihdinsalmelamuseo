// Blades that wrap around the camera: meadow grass, lawns, crops, reeds and the low plants of the forest floor.
import * as THREE from 'three';
import { withGI } from './core.js';
import { rng, build } from './geo.js';
import { WIND } from './trees.js';
import { groundAt, HEAD, LAKE } from './land.js';
import { uni, COVER } from './ground.js';

const SIZE = 192; // metres and texels of the height window; it wraps like a torus
const data = new Float32Array(SIZE * SIZE), heightMap = new THREE.DataTexture(data, SIZE, SIZE, THREE.RedFormat, THREE.FloatType);
heightMap.wrapS = heightMap.wrapT = THREE.RepeatWrapping; heightMap.minFilter = heightMap.magFilter = THREE.LinearFilter;
let ox = 1e9, oz = 1e9;
const wrap = v => (v % SIZE + SIZE) % SIZE;
/** Keep the ground heights around the camera in a texture. */
export function updateHeightMap(cam) {
  const nx = Math.floor(cam.position.x) - SIZE / 2, nz = Math.floor(cam.position.z) - SIZE / 2; if (nx === ox && nz === oz) return;
  const set = (x, z) => { data[wrap(z) * SIZE + wrap(x)] = groundAt(x, z); };
  if (Math.abs(nx - ox) >= SIZE || Math.abs(nz - oz) >= SIZE) { for (let z = nz; z < nz + SIZE; z++) for (let x = nx; x < nx + SIZE; x++) set(x, z); }
  else {
    for (let x = nx > ox ? ox + SIZE : nx; x < (nx > ox ? nx + SIZE : ox); x++) for (let z = nz; z < nz + SIZE; z++) set(x, z);
    for (let z = nz > oz ? oz + SIZE : nz; z < (nz > oz ? nz + SIZE : oz); z++) for (let x = nx; x < nx + SIZE; x++) set(x, z);
  }
  ox = nx; oz = nz; heightMap.needsUpdate = true;
}

function tuft(blades, width, spread, seed) {
  const r = rng(seed), P = [], N = [], U = [], I = [];
  for (let b = 0; b < blades; b++) {
    const a = r() * 6.28, d = spread * Math.sqrt(r()), h = 0.55 + 0.45 * r(), l = (r() - 0.5) * 0.9, ca = Math.cos(a), sa = Math.sin(a), o = P.length / 3, t = r(), k = a * 3;
    for (const [y, w] of [[0, 1], [0.38, 0.85], [0.75, 0.5], [1, 0.02]]) for (const s of y === 1 ? [0] : [-1, 1]) {
      P.push(d * Math.cos(k) + ca * width * w * s + sa * l * y * y * 0.32, y * h, d * Math.sin(k) + sa * width * w * s - ca * l * y * y * 0.32); N.push(-sa * 0.35, 1, ca * 0.35); U.push(t, y);
    }
    I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4, o + 3, o + 5, o + 4, o + 4, o + 5, o + 6);
  }
  return build(P, N, U, I);
}

const PLACE = `
vec2 c=cameraPosition.xz, w=mod(iD.xy-c,R0*2.)-R0; float dd=length(w); w+=c;
vec4 hard, soft; roadsOf(w,hard,soft); vec4 cv=coverOf(w); float rnd=fract(iD.z*3.7), rn2=fract(iD.z*17.3), y0=texture2D(hMap,(w+.5)/${SIZE}.).r, lvl=distance(w,levels.zw)<620.?levels.y:levels.x, dl=y0-lvl;
float off=min(soft.z<-.5?soft.x+.3:soft.x-.05, hard.x-.55), clump=vn(w*.33), home=1.-smoothstep(24.,34.,length(w-vec2(1.,8.)));
float hi=.23*(.45+.75*clump)*1.25, wide=1.; vec3 lo=vec3(.055,.085,.018), top=mix(vec3(.17,.26,.05),vec3(.32,.31,.10),fract(rnd+uv.x*.6)*.8);
hi*=1.+.9*smoothstep(.55,.9,vn(w*.07)); if(rn2>.955&&uv.y>.8) top=rnd>.6?vec3(.75,.75,.68):rnd>.3?vec3(.75,.58,.06):vec3(.42,.2,.5);
float lawn=max(cv.a,home); hi=mix(hi,.13*(.5+clump),lawn); 
if(cv.r>.5){ hi=(.1+.16*rnd)*step(rn2,.62)*smoothstep(.25,.6,vn(w*.21)*.7+clump*.4); wide=1.7; lo=vec3(.03,.05,.012); top=mix(vec3(.10,.17,.04),vec3(.15,.20,.06),rnd); }
if(cv.g>.5){ vec4 inf=textureLod(cInfo,mapUv(w),0.), cr=textureLod(cCrop,mapUv(w),0.); hi=inf.b*(.85+.25*rnd); wide=inf.b>.2?1.75:1.; lo=cr.rgb*vec3(.42,.5,.4); top=cr.rgb*(1.1+.5*rnd);
  float an=.5*atan(inf.g*2.-1.,inf.r*2.-1.), ac=dot(w,vec2(-sin(an),cos(an))), tr=abs(abs(mod(ac+9.,18.)-9.)-.95); if(tr<.3) hi*=.12; }
float reed=max(cv.b,step(-.6,dl)*step(dl,.12)*step(.5,vn(w*.027))); // reeds stand in shallow water too
if(reed>.5){ hi=(1.1+.8*rnd)*(.6+.6*clump); wide=1.9; lo=vec3(.10,.10,.04); top=mix(vec3(.20,.27,.08),vec3(.36,.31,.15),rnd*.7); }
hi*=smoothstep(reed>.5?-.6:.12,reed>.5?-.35:.4,dl);
hi*=smoothstep(.0,.35,off+(clump-.5)*.3); if(w.x>-9.9&&w.x<5.1&&w.y>-4.65&&(w.y<4.65||w.x>-.3&&w.y<8.45)) hi=0.;
float s=iD.w*FADE; float a=iD.z; mat2 ro=mat2(cos(a),sin(a),-sin(a),cos(a)); float tall=hi*s;
vec3 transformed=vec3(ro*position.xz*(.6+s)*wide*SPREAD,position.y*tall).xzy; vec3 wp=vec3(w.x,0.,w.y); ${WIND}
transformed.xz+=wd*(.03+.09*tall)*uv.y*uv.y*s; transformed+=vec3(w.x,y0-.012,w.y); if(tall<.02) transformed=vec3(0.,-500.,0.); vG=mix(lo,top,uv.y*(.75+.25*uv.y));`;

function layer(scene, { count, radius, geometry, fade, spread, seed }) {
  const r = rng(seed), g = new THREE.InstancedBufferGeometry(), D = new Float32Array(count * 4); g.index = geometry.index; for (const k in geometry.attributes) g.setAttribute(k, geometry.attributes[k]);
  for (let i = 0; i < count; i++) { D[i * 4] = r() * radius * 2; D[i * 4 + 1] = r() * radius * 2; D[i * 4 + 2] = r() * 6.28; D[i * 4 + 3] = 0.6 + 0.8 * r(); }
  g.setAttribute('iD', new THREE.InstancedBufferAttribute(D, 4)); g.instanceCount = count;
  const m = withGI(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.75, side: THREE.DoubleSide }), { key: 'ruoho' + radius,
    uniforms: { ...uni, hMap: { value: heightMap }, levels: { value: new THREE.Vector4(LAKE, HEAD.levels[3], -545, 805) } },
    vert: [['#include <common>', `#include <common>\nattribute vec4 iD; uniform sampler2D hMap; uniform vec4 levels; uniform float uTime; varying vec3 vG;\n#define R0 ${radius}.\n#define FADE ${fade}\n#define SPREAD ${spread}\n${COVER}`],
      ['#include <beginnormal_vertex>', 'vec3 objectNormal=normal;'], ['#include <begin_vertex>', PLACE]],
    frag: [['#include <common>', '#include <common>\nvarying vec3 vG;'], ['#include <map_fragment>', 'diffuseColor.rgb=vG;'], ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'],
      ['#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directSpecular*=.35; reflectedLight.indirectSpecular*=.4;']] });
  const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.receiveShadow = true; scene.add(mesh); return mesh;
}
export function buildGrass(scene, q) {
  layer(scene, { count: [7000, 24000, 48000][q], radius: [16, 23, 28][q], geometry: tuft(7, 0.0075, 0.13, 4), fade: `(1.-smoothstep(R0*.6,R0,dd))`, spread: '1.', seed: 4 });
  // a thinner and coarser ring further out keeps crops and tall grass standing
  const R = [40, 62, 84][q]; layer(scene, { count: [5000, 16000, 34000][q], radius: R, geometry: tuft(5, 0.017, 0.24, 9), fade: `(1.-smoothstep(R0*.62,R0,dd))*smoothstep(${[9, 14, 17][q]}.,${[16, 23, 28][q]}.,dd)`, spread: '1.25', seed: 5 });
}
