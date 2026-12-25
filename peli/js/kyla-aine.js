// The village's one material: a stack of wall, roof and wood textures chosen per vertex, plus the sign sheet.
// Also the geometry builder whose shapes carry the layer numbers.
import * as THREE from 'three';
import { M, B, Batch, withGI, tex } from './core.js';
import { WIND } from './trees.js';

/** Texture layers. Order is that of img/kyla_c.webp from the top. */
export const L = {
  RIMA: 0, PANEELI: 1, PUNA: 2, HARMAA: 3, HIRSI: 4, TIILI: 5, KALKKI: 6, RAPPAUS: 7, KATTO: 8, PELTI: 9,
  POIMU: 10, HUOPA: 11, MAALI: 12, LASI: 13, SISA: 14, PUU: 15, KUORI: 16, POLLI: 17, SILEA: 18, KIVI: 19,
  SORA: 20, KYLTTI: 30,
};
// metres covered by one picture (u, v), roughness, strength of the normal map
const TILE = [
  [1.2, 1.2, 0.72, 1], [1.16, 1.16, 0.7, 1], [1.2, 1.2, 0.93, 1], [1.1, 1.6, 0.92, 1], [1.2, 1.2, 0.8, 1],
  [1.14, 1.08, 0.88, 0.9], [1.14, 1.08, 0.9, 0.8], [1.6, 1.6, 0.93, 0.8], [1.2, 1.38, 0.82, 1], [1.2, 1.2, 0.5, 0.8],
  [1.2, 1.2, 0.5, 1], [2, 1.33, 0.95, 0.8], [0.8, 0.8, 0.6, 0.6], [1, 1, 0.03, 0], [1.1, 1.1, 0.8, 0.8],
  [1.7, 0.7, 0.85, 0.9], [0.8, 0.8, 0.95, 1], [1, 1, 0.8, 0.7], [1, 1, 0.38, 0.4], [2, 2, 0.92, 1], [1.4, 1.4, 0.95, 1],
];
const SIZE = 512, COUNT = TILE.length;

async function layers(name) {
  const img = new Image();
  img.src = new URL('../img/' + name, import.meta.url).href;
  await img.decode();
  const c = document.createElement('canvas');
  c.width = SIZE; c.height = SIZE * COUNT;
  const x = c.getContext('2d', { willReadFrequently: true });
  x.drawImage(img, 0, 0);
  return new Uint8Array(x.getImageData(0, 0, SIZE, SIZE * COUNT).data.buffer);
}
function arrayTexture(data, srgb) {
  const t = new THREE.DataArrayTexture(data, SIZE, SIZE, COUNT);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter;
  t.generateMipmaps = true; t.anisotropy = 8;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

/* World-projected coordinates: neighbouring pieces continue each other's pattern.
   aK.y = 1 keeps the shape's own uv (things that move). */
const VERT = `
  mat4 kM=modelMatrix;
  #ifdef USE_BATCHING
  kM=modelMatrix*batchingMatrix;
  #endif
  if(aK.y>.5) vT=vec3(uv,aK.x);
  else { vec3 kp=(kM*vec4(transformed,1.)).xyz, kn=normalize((vec4(transformedNormal,0.)*viewMatrix).xyz);
    vec3 kt=abs(kn.y)>.995?vec3(1.,0.,0.):normalize(vec3(kn.z,0.,-kn.x)), kb=cross(kn,kt);
    vT=vec3(dot(kp,kt),-dot(kp,kb),aK.x); }
  vNormalMapUv=vT.xy;`;
const FRAG_PARS = `
uniform highp sampler2DArray kC,kB; uniform sampler2D kS; uniform vec4 kU[${COUNT}]; varying vec3 vT; vec4 kq; int kL;`;

export async function initVillageMaterial(signs) {
  const [c, n] = await Promise.all([layers('kyla_c.webp'), layers('kyla_n.webp')]);
  const flat = new THREE.DataTexture(new Uint8Array([128, 128, 255, 255]), 1, 1);
  flat.needsUpdate = true;
  const uniforms = {
    kC: { value: arrayTexture(c, true) }, kB: { value: arrayTexture(n, false) }, kS: { value: signs },
    kU: { value: TILE.map(t => new THREE.Vector4(...t)) },
  };
  M.kyla = withGI(new THREE.MeshStandardMaterial({ vertexColors: true, normalMap: flat, roughness: 1 }), {
    key: 'kyla', uniforms, fragPars: FRAG_PARS,
    vert: [
      ['#include <common>', '#include <common>\nattribute vec2 aK; varying vec3 vT;'],
      ['#include <worldpos_vertex>', '#include <worldpos_vertex>\n' + VERT],
    ],
    frag: [
      ['#include <map_fragment>', `
        kL=int(vT.z+.5); vec3 kc;
        if(kL<${COUNT}){ kq=kU[kL]; vec2 kt=vT.xy/kq.xy; kc=texture(kC,vec3(kt,vT.z)).rgb;
          if(kL!=${L.LASI}&&kL!=${L.POLLI}) kc*=.72+.36*texture(kC,vec3(vT.xy*.083,${L.RAPPAUS}.)).g; }
        else { kq=vec4(1.,1.,.42,0.); kc=texture2D(kS,vT.xy).rgb; }
        diffuseColor.rgb*=kc;`],
      ['#include <roughnessmap_fragment>', 'float roughnessFactor=kq.z;'],
      ['#include <normal_fragment_maps>', `if(kq.w>0.){ vec3 mapN=texture(kB,vec3(vT.xy/kq.xy,vT.z)).xyz*2.-1.;
        mapN.xy*=kq.w; normal=normalize(tbn*mapN); }`],
      ['#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        if(kL==${L.LASI}) material.specularColor=material.specularColorBlended=vec3(.12);`],
    ],
  });
  // leaves of bushes, hedges and apple trees
  const leaf = tex('lehvat.webp', true, false);
  M.kylaL = withGI(new THREE.MeshStandardMaterial({
    map: leaf, vertexColors: true, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62,
  }), {
    key: 'kylaL',
    vert: [
      ['#include <common>', '#include <common>\nuniform float uTime;'],
      ['#include <begin_vertex>', `vec3 transformed=position; vec3 wp=(modelMatrix*vec4(position,1.)).xyz;
        ${WIND} transformed.xz+=wd*.03*(uv.y*.7+.3);`],
    ],
    frag: [
      ['#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal=normalize(vNormal);'],
      ['#include <opaque_fragment>', `float bk=pow(max(0.,dot(normalize(-(vec4(geometryPosition,0.)*viewMatrix).xyz),-sunDir)),3.);
        outgoingLight+=diffuseColor.rgb*vec3(1.1,1.2,.5)*bk*1.2;\n#include <opaque_fragment>`],
    ],
  });
}

/** Batch with a pool: taking and giving back an instance costs nothing even when hundreds come and go. */
export class PoolBatch extends Batch {
  constructor(name, scene, o) { super(name, scene, o); this.pool = []; this.visible = false; }
  put(geoId, m, color) {
    const id = this.pool.pop();
    this.visible = true;
    if (id === undefined) return super.put(geoId, m, color);
    this.setGeometryIdAt(id, geoId); this.setVisibleAt(id, true);
    this.setMatrixAt(id, m); this.setColorAt(id, color || WHITE);
    return id;
  }
  deleteInstance(id) { this.setVisibleAt(id, false); this.pool.push(id); return this; }
}
const WHITE = new THREE.Color(1, 1, 1);
export function initBatches(scene) {
  B.kyla = new PoolBatch('kyla', scene, { inst: 6000, verts: 90000 });
  B.kylaL = new PoolBatch('kylaL', scene, { inst: 64, verts: 16000 });
}

/* ---------- shapes ---------- */
const v = new THREE.Vector3(), n3 = new THREE.Matrix3();
export const rgb = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
const ONE = [1, 1, 1];
// box faces: corner signs in counter-clockwise order seen from outside
const FACES = {
  px: [[1, -1, 1], [1, -1, -1], [1, 1, -1], [1, 1, 1]], nx: [[-1, -1, -1], [-1, -1, 1], [-1, 1, 1], [-1, 1, -1]],
  py: [[-1, 1, 1], [1, 1, 1], [1, 1, -1], [-1, 1, -1]], ny: [[-1, -1, -1], [1, -1, -1], [1, -1, 1], [-1, -1, 1]],
  pz: [[-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]], nz: [[1, -1, -1], [-1, -1, -1], [-1, 1, -1], [1, 1, -1]],
};
export class Shape {
  constructor() { this.P = []; this.N = []; this.U = []; this.C = []; this.K = []; this.I = []; }
  get count() { return this.P.length / 3; }
  /** Four corners counter-clockwise seen from the front. uv: four pairs in metres, or none for the world pattern. */
  quad(a, b, c, d, layer, col = ONE, uv) {
    const o = this.count, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], wx = d[0] - a[0], wy = d[1] - a[1], wz = d[2] - a[2];
    let x = uy * wz - uz * wy, y = uz * wx - ux * wz, z = ux * wy - uy * wx;
    if (x * x + y * y + z * z < 1e-12) { // first corner doubled: use the other side
      const px = c[0] - b[0], py = c[1] - b[1], pz = c[2] - b[2], qx = d[0] - b[0], qy = d[1] - b[1], qz = d[2] - b[2];
      x = py * qz - pz * qy; y = pz * qx - px * qz; z = px * qy - py * qx;
    }
    const l = Math.hypot(x, y, z) || 1;
    [a, b, c, d].forEach((p, i) => {
      this.P.push(p[0], p[1], p[2]); this.N.push(x / l, y / l, z / l); this.C.push(col[0], col[1], col[2]);
      this.U.push(uv ? uv[i][0] : 0, uv ? uv[i][1] : 0); this.K.push(layer, uv ? 1 : 0);
    });
    this.I.push(o, o + 1, o + 2, o, o + 2, o + 3);
    return this;
  }
  /** o: m matrix, skip 'px ny', own: grain axis 0-2 for the shape's own uv, face: {pz: [layer, colour]} */
  box(w, h, d, x = 0, y = 0, z = 0, layer = L.MAALI, col = ONE, o = {}) {
    const s = [w / 2, h / 2, d / 2], at = [x, y, z];
    for (const f in FACES) {
      if (o.skip?.includes(f)) continue;
      const q = FACES[f].map(k => {
        const p = k.map((e, i) => e * s[i] + at[i]);
        if (!o.m) return p;
        v.set(...p).applyMatrix4(o.m); return [v.x, v.y, v.z];
      });
      let uv;
      if (o.own !== undefined) {
        const g = o.own, axis = 'xyz'.indexOf(f[1]), a = axis === g ? (g + 1) % 3 : g, b = 3 - axis - a;
        uv = FACES[f].map(k => [k[a] * s[a] + (o.ou || 0), k[b] * s[b] + axis * 0.37 + (o.ov || 0)]);
      }
      const [la, co] = o.face?.[f] || [layer, col];
      this.quad(...q, la, co, uv);
    }
    return this;
  }
  /** Round bar along y (or along the y of o.m), own uv. */
  cyl(r, h, seg, x = 0, y = 0, z = 0, layer = L.PUU, col = ONE, o = {}) {
    const r2 = o.r2 ?? r, base = this.count, m = o.m, ends = o.ends ?? true, len = Math.hypot(r - r2, h);
    const put = (px, py, pz, nx, ny, nz, u, w, la, c) => {
      v.set(px + x, py + y, pz + z); if (m) v.applyMatrix4(m); this.P.push(v.x, v.y, v.z);
      v.set(nx, ny, nz); if (m) v.transformDirection(m); this.N.push(v.x, v.y, v.z);
      this.U.push(u, w); this.C.push(...c); this.K.push(la, 1);
    };
    for (let i = 0; i <= seg; i++) {
      const a = i / seg * Math.PI * 2, cs = Math.cos(a), sn = Math.sin(a), k = (r - r2) / len;
      put(r * cs, -h / 2, r * sn, cs, k, sn, -h / 2, a * r, layer, col); put(r2 * cs, h / 2, r2 * sn, cs, k, sn, h / 2, a * r, layer, col);
    }
    for (let i = 0; i < seg; i++) { const q = base + i * 2; this.I.push(q, q + 1, q + 2, q + 2, q + 1, q + 3); }
    if (ends) for (const s of [-1, 1]) {
      const c0 = this.count, rr = s < 0 ? r : r2, la = o.endLayer ?? layer, ec = o.endCol || col, us = o.endLayer === undefined ? rr : 0.5;
      if (rr < 1e-4) continue;
      put(0, s * h / 2, 0, 0, s, 0, 0.5, 0.5, la, ec);
      for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2; put(rr * Math.cos(a), s * h / 2, rr * Math.sin(a), 0, s, 0, 0.5 + Math.cos(a) * us, 0.5 + Math.sin(a) * us, la, ec); }
      for (let i = 1; i <= seg; i++) s > 0 ? this.I.push(c0, c0 + i + 1, c0 + i) : this.I.push(c0, c0 + i, c0 + i + 1);
    }
    return this;
  }
  /** Copy in another finished shape. */
  add(g, m, color) {
    const o = this.count, a = g.attributes, p = a.position.array, n = a.normal.array, c = a.color.array;
    const e = m.elements, f = n3.getNormalMatrix(m).elements, cr = color?.r ?? 1, cg = color?.g ?? 1, cb = color?.b ?? 1;
    for (let i = 0; i < p.length; i += 3) {
      const x = p[i], y = p[i + 1], z = p[i + 2], u = n[i], w = n[i + 1], t = n[i + 2];
      this.P.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14]);
      const nx = f[0] * u + f[3] * w + f[6] * t, ny = f[1] * u + f[4] * w + f[7] * t, nz = f[2] * u + f[5] * w + f[8] * t, l = Math.hypot(nx, ny, nz) || 1;
      this.N.push(nx / l, ny / l, nz / l); this.C.push(c[i] * cr, c[i + 1] * cg, c[i + 2] * cb);
    }
    const uu = a.uv.array, k = a.aK?.array;
    for (let i = 0; i < uu.length; i++) this.U.push(uu[i]);
    if (k) for (let i = 0; i < k.length; i++) this.K.push(k[i]);
    const ix = g.index.array; for (let i = 0; i < ix.length; i++) this.I.push(ix[i] + o);
    return this;
  }
  done() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', f(this.P, 3)); g.setAttribute('normal', f(this.N, 3)); g.setAttribute('uv', f(this.U, 2));
    g.setAttribute('color', f(this.C, 3)); if (this.K.length) g.setAttribute('aK', f(this.K, 2));
    g.setIndex(this.count > 65535 ? new THREE.Uint32BufferAttribute(this.I, 1) : new THREE.Uint16BufferAttribute(this.I, 1));
    return g;
  }
}

/** Finished shapes by name, shared by the batches and the merged meshes. */
const store = new Map();
export function shape(key, make) {
  let g = store.get(key);
  if (!g) { const s = new Shape(); make(s); g = s.done(); g.key = key; store.set(key, g); }
  return g;
}
