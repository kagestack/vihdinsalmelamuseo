// Boards, logs, bricks and tiles of the house as geometry, plus the materials whose grain runs on from piece to piece.
// Every strip lies along its own local x, y is its width and z its thickness.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { M, withGI } from './core.js';
import { box, build, rng, splinter, TU, TV } from './geo.js';
import { V, mat } from './base.js';

export const FY = 0.45, LOG = 0.3; // floor height, height of one log

/* ---------- materials ---------- */
// The texture is shifted by the place of the piece, so an opened wall looks the same as the whole one.
const HEAD = '#include <uv_vertex>\n#ifdef USE_BATCHING\n{ mat4 bM=getBatchingMatrix(getIndirectIndex(gl_DrawID)); vec3 bT=bM[3].xyz; vec2 o;';
const TAIL = 'vMapUv+=o;\n#ifdef USE_NORMALMAP\nvNormalMapUv+=o;\n#endif\n}\n#endif';
const BOARD = `o=vec2(dot(bT,bM[0].xyz)/${TU},dot(bT,bM[1].xyz)/${TV}+dot(bT,bM[2].xyz)*.37);`;
const LOGS = `vec3 wp=(bM*vec4(position,1.)).xyz; float rw=floor((wp.y-${FY})/${LOG}), pl=floor(dot(bT,bM[2].xyz)*2.+.25);
 o=vec2(dot(bT,bM[0].xyz)/${TU}+fract(sin(rw*12.98+pl*3.1)*43758.5),rw*.37);`;
export function houseMaterials() {
  const make = (name, from, rule, relief = from) => {
    const m = new THREE.MeshStandardMaterial({ map: M[from].map, normalMap: M[relief].normalMap, roughness: M[from].roughness });
    m.normalScale.copy(M[relief].normalScale); m.color.copy(M[from].color);
    M[name] = withGI(m, { key: name, vert: [['#include <uv_vertex>', HEAD + rule + TAIL]] });
  };
  make('hirsiW', 'hirsi', LOGS); make('hirsimW', 'hirsim', LOGS); make('hirsikW', 'maali', LOGS, 'hirsi');
  make('punaW', 'puna', BOARD); make('maaliW', 'maali', BOARD); make('puuW', 'puu', BOARD);
  make('rappausW', 'rappaus', `vMapUv=uv*vec2(${TU / 1.4},${TV / 1.4});\n#ifdef USE_NORMALMAP\nvNormalMapUv=vMapUv;\n#endif\no=vec2(dot(bT,bM[0].xyz)+dot(bT,bM[2].xyz)*.7,dot(bT,bM[1].xyz))/1.4;`);
  papers();
}
/** Loose pieces use the plain material, otherwise the grain would swim as they fall. */
export const plainMat = k => k === 'hirsikW' ? 'maali' : k.endsWith('W') ? k.slice(0, -1) : k;

function papers() { // three wallpapers, drawn at load
  const draw = (name, size, rough, f) => {
    const c = document.createElement('canvas'); c.width = c.height = 256;
    f(c.getContext('2d'), rng(name.length * 7 + size));
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8;
    M[name.slice(0, -1)] = withGI(new THREE.MeshStandardMaterial({ map: t, roughness: rough, side: THREE.DoubleSide }), { key: 'paperi' });
    const rule = `o=vec2(dot(bT,bM[1].xyz)*${(1 / size).toFixed(4)},dot(bT,bM[0].xyz)*${(1 / size).toFixed(4)}); vMapUv=uv.yx*vec2(${(TV / size).toFixed(4)},${(TU / size).toFixed(4)});`;
    M[name] = withGI(new THREE.MeshStandardMaterial({ map: t, roughness: rough, side: THREE.DoubleSide }), { key: name, vert: [['#include <uv_vertex>', HEAD + rule + 'vMapUv+=o;\n}\n#endif']] });
  };
  const speck = (g, r, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${r() < 0.5 ? '60,50,30' : '255,255,245'},${a * r()})`; g.fillRect(r() * 256, r() * 256, 2 + r() * 5, 1 + r() * 4); } };
  draw('raitaW', 0.32, 0.92, (g, r) => { // blue-grey stripes
    g.fillStyle = '#93a2a3'; g.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 4; i++) {
      g.fillStyle = '#87989b'; g.fillRect(i * 64 + 8, 0, 26, 256);
      for (const x of [4, 38, 46]) { g.fillStyle = 'rgba(226,230,220,.8)'; for (let y = 0; y < 256; y += 8) g.fillRect(i * 64 + x, y, 2.4, 5); }
    }
    speck(g, r, 260, 0.05);
  });
  draw('kukkaW', 0.42, 0.92, (g, r) => { // small sprigs on cream
    g.fillStyle = '#e5d6b9'; g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) {
      const x = i * 64 + (j % 2) * 32 + 16, y = j * 64 + 32;
      g.strokeStyle = 'rgba(122,128,88,.75)'; g.lineWidth = 1.6; g.beginPath(); g.moveTo(x - 14, y + 14); g.quadraticCurveTo(x - 2, y + 6, x + 8, y - 12); g.stroke();
      for (const [a, b, s, c] of [[-2, -3, 6.5, '#b98d74'], [10, -14, 4.5, '#c39a80'], [-14, 12, 4, '#a9b08a'], [6, 6, 3.6, '#8e9a70']]) {
        g.fillStyle = c; g.globalAlpha = 0.8;
        for (const ox of [0, 256, -256]) for (let k = 0; k < 5; k++) { g.beginPath(); g.arc(x + a + ox + Math.cos(k * 1.257) * s * 0.55, y + b + Math.sin(k * 1.257) * s * 0.55, s * 0.5, 0, 7); g.fill(); }
        g.globalAlpha = 1;
      }
    }
    speck(g, r, 200, 0.05);
  });
  draw('persikkaW', 0.24, 0.94, (g, r) => { // peach with a fine lattice
    g.fillStyle = '#dcb48a'; g.fillRect(0, 0, 256, 256);
    for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++) { g.fillStyle = (i + j) % 2 ? '#d2a87e' : '#e4c19b'; g.save(); g.translate(i * 16 + 8, j * 16 + 8); g.rotate(0.785); g.fillRect(-4, -4, 8, 8); g.restore(); }
    speck(g, r, 200, 0.04);
  });
}

/* ---------- building a layer out of strips ---------- */
/** Put a geometry in place and shift its texture along: 1 only along the grain, 2 both ways. */
export function place(g, x, y, z = 0, shift = 2) {
  g.translate(x, y, z);
  const u = g.attributes.uv;
  if (shift) for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) + x / TU, u.getY(i) + (shift > 1 ? y / TV : 0));
  return g;
}
/** Squared log: bevelled long edges, straight ends so that neighbours join. z0..z1 is its thickness. */
export function logGeo(len, h, z0, z1, c = 0.028) {
  const pts = [[z0, -h / 2 + c], [z0, h / 2 - c], [z0 + c * 0.8, h / 2], [z1 - c * 0.8, h / 2], [z1, h / 2 - c], [z1, -h / 2 + c], [z1 - c * 0.8, -h / 2], [z0 + c * 0.8, -h / 2]];
  const nn = [[-1, 0], [-1, 0], [0, 1], [0, 1], [1, 0], [1, 0], [0, -1], [0, -1]], P = [], N = [], U = [], I = [], x = len / 2;
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8, a = pts[i], b = pts[j], o = P.length / 3;
    for (const [p, n] of [[a, nn[i]], [b, nn[j]]]) for (const s of [-1, 1]) {
      P.push(s * x, p[1], p[0]); N.push(0, n[1], n[0]);
      U.push(s * x / TU, (Math.abs(n[0]) ? p[1] : p[1] + (p[0] - z0) * 0.5) / TV);
    }
    I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2);
  }
  for (const s of [-1, 1]) {
    const o = P.length / 3;
    for (const p of pts) { P.push(s * x, p[1], p[0]); N.push(s, 0, 0); U.push(p[0] / TU, p[1] / TV); }
    for (let i = 1; i < 7; i++) I.push(o, o + i, o + i + 1);
  }
  return wind(build(P, N, U, I));
}
/** Make every triangle face the way its normals point. */
export function wind(g) {
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, a = V(), b = V(), c = V(), m = V();
  for (let i = 0; i < ix.length; i += 3) {
    a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]).sub(a); c.fromBufferAttribute(p, ix[i + 2]).sub(a);
    m.fromBufferAttribute(n, ix[i]);
    if (b.cross(c).dot(m) < 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; }
  }
  return g;
}

/* ---------- broken wood ---------- */
/** Fresh splinters standing out of a broken end, towards +x. */
export function spikes(w, t, seed, len = 0.1) {
  const r = rng(seed * 31 + 5), n = Math.max(3, Math.min(11, Math.round(w / 0.022))), P = [], N = [], U = [], I = [];
  for (let i = 0; i < n; i++) {
    const y = -w / 2 + w * (i + 0.5) / n, hw = w / n * (0.45 + 0.4 * r()), l = len * (0.25 + 1.0 * r() * r() + 0.15), z0 = -t / 2 + t * 0.12 * r(), z1 = t / 2 - t * 0.12 * r();
    const tip = [l, y + (r() - 0.5) * hw, (z0 + z1) / 2 + (r() - 0.5) * t * 0.6], q = [[y - hw, z0], [y + hw, z0], [y + hw, z1], [y - hw, z1]];
    for (let k = 0; k < 4; k++) {
      const a = q[k], b = q[(k + 1) % 4], o = P.length / 3, ny = [0, 1, 0, -1][k], nz = [-1, 0, 1, 0][k];
      P.push(-0.012, a[0], a[1], -0.012, b[0], b[1], ...tip);
      for (let j = 0; j < 3; j++) N.push(0.25, ny * 0.96, nz * 0.96);
      U.push(0, a[0] / TV, 0, (b[0] + b[1] - a[1]) / TV, l / TU, y / TV);
      I.push(o, o + 1, o + 2);
    }
  }
  return wind(build(P, N, U, I));
}
/** Marks a blow leaves on wood that holds: a bruise with torn fibres, or a narrow cut. Lies on the surface, facing +z. */
export function bruise(seed) {
  const r = rng(seed * 17 + 3), P = [0, 0, -0.004], N = [0, 0, 1], U = [0, 0], I = [], n = 16;
  for (let i = 0; i < n; i++) { // torn oval, longer along the grain
    const a = i / n * Math.PI * 2, k = (i % 2 ? 0.55 : 1) * (0.75 + 0.5 * r());
    P.push(Math.cos(a) * 0.105 * k, Math.sin(a) * 0.05 * k, 0.003); N.push(Math.cos(a) * 0.5, Math.sin(a) * 0.5, 0.8); U.push(Math.cos(a) * 0.1 / TU, Math.sin(a) * 0.1 / TV);
    I.push(0, 1 + i, 1 + (i + 1) % n);
  }
  for (let i = 0; i < 7; i++) { // lifted fibres
    const a = (r() - 0.5) * 0.09, x = (r() - 0.5) * 0.12, s = r() < 0.5 ? -1 : 1, l = 0.05 + r() * 0.09, o = P.length / 3;
    P.push(x, a - 0.004, 0.002, x, a + 0.005, 0.002, x + s * l, a + (r() - 0.5) * 0.02, 0.012 + r() * 0.022);
    N.push(0, 0, 1, 0, 0, 1, 0, 0, 1); U.push(x / TU, a / TV, x / TU, a / TV, (x + l) / TU, a / TV); I.push(o, o + 1, o + 2, o, o + 2, o + 1);
  }
  return wind(build(P, N, U, I));
}
export function notch(seed) { // axe cut, across the grain and a little askew
  const r = rng(seed * 13 + 1), k = (r() - 0.5) * 0.05, h = 0.075, w = 0.017 + 0.01 * r();
  const P = [0, -h, 0.003, w, -h * 0.2, 0.004, w * 0.8, h * 0.35, 0.004, k * 0.2, h, 0.003, -w, h * 0.2, 0.004, -w * 0.8, -h * 0.35, 0.004, 0, -h * 0.75, 0.002, 0, h * 0.75, 0.002];
  for (let i = 0; i < P.length; i += 3) P[i] += P[i + 1] * (0.25 + k * 4);
  const N = [], U = [], I = [0, 1, 6, 1, 2, 7, 1, 7, 6, 2, 3, 7, 3, 4, 7, 4, 5, 6, 4, 6, 7, 5, 0, 6];
  for (let i = 0; i < 8; i++) { N.push(i === 1 || i === 2 ? -0.6 : i === 4 || i === 5 ? 0.6 : 0, 0, 0.8); U.push(P[i * 3] / TU, P[i * 3 + 1] / TV); }
  return wind(build(P, N, U, I));
}
export { splinter, box, mergeGeometries, mat, TU, TV };

/* ---------- roof tiles ---------- */
/** Wavy clay tiles over w x l metres, lowest edge towards +z. */
export function tileGeo(w, l, x0 = 0) {
  const P = [], N = [], U = [], I = [], nx = Math.max(6, Math.round(w / 0.034)), rows = Math.max(1, Math.round(l / 0.36));
  const f = x => 0.028 * Math.pow(0.5 + 0.5 * Math.sin((x + x0) / 0.24 * Math.PI * 2), 1.6), c = nx + 1;
  for (let r = 0; r < rows; r++) {
    const z0 = -l / 2 + l * r / rows, z1 = -l / 2 + l * (r + 1) / rows + 0.02, o = P.length / 3;
    for (const [z, y, front] of [[z0, 0.012, 0], [z1, 0.04, 0], [z1, 0.012, 1]]) for (let i = 0; i <= nx; i++) {
      const x = -w / 2 + w * i / nx, e = 0.004, s = (f(x + e) - f(x - e)) / (2 * e);
      P.push(x, f(x) + y + 0.03, z); front ? N.push(0, 0, 1) : N.push(-s, 1, 0.08); U.push(x, z);
    }
    for (const k of [0, 1]) for (let i = 0; i < nx; i++) { const a = o + k * c + i; I.push(a, a + c, a + 1, a + 1, a + c, a + c + 1); }
  }
  const g = build(P, N, U, I); g.normalizeNormals(); return g;
}
