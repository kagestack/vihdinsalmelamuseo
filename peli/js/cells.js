// Wall, window, ceiling and roof pieces made of strips, so they can be cut open board by board (see chunks.js).
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { W, V, I4, mat, mul, T, part, voxBox, addVox } from './base.js';
import { addChunk, strip } from './chunks.js';
import { LOG, TU, box, logGeo, tileGeo } from './strips.js';

const PI = Math.PI, n3 = x => x.toFixed(3);
// frames: where a strip's own x (grain), y (width) and z (thickness) point
export const UP = mat(0, 0, 0, 0, 0, PI / 2); // upright in a wall
const basis = (x, y, z) => new THREE.Matrix4().makeBasis(V(...x), V(...y), V(...z));
export const FLAT_X = basis([1, 0, 0], [0, 0, -1], [0, 1, 0]); // lying, grain along x
export const FLAT_Z = basis([0, 0, 1], [1, 0, 0], [0, 1, 0]); // lying, grain along z

/* ---------- skins: how one strip looks ---------- */
const board = (m, color, w, t, o = {}) => ({
  mat: m, color, raw: o.raw, key: `la${n3(w)}_${n3(t)}_${o.c ?? 0}`, make: l => box(l, w, t, { c: o.c ?? 0, grain: 0 }),
});
/** Beaded panel board: two beads to a board. */
function beaded(color, w, side) {
  const make = l => mergeGeometries([box(l, w, 0.014, { c: 0, grain: 0 }),
    ...[-1, 1].map(s => T(box(l, w / 2 - 0.007, 0.02, { c: 0.0065, grain: 0 }), 0, s * w / 4, side * 0.003))]);
  return { mat: 'maaliW', color, raw: side, key: `hp${n3(w)}_${side}`, make };
}
const logSkin = (m, color, z0, z1, raw) => ({ mat: m, color, log: 1, raw, z: (z0 + z1) / 2, key: `hi${z0}_${z1}`, make: l => logGeo(l, LOG - 0.004, z0, z1) });

/* ---------- log walls ---------- */
/**
 * One wall piece. inner and back: [log material, colour, height of the panel boards in this piece, their colour];
 * outer: red boarding outside; trim: a board along the lower edge. Local +z points out.
 */
export function wallCell(m, w, h, { inner, back, outer, trim, pal }) {
  const n = Math.max(1, Math.round(h / LOG)), L = [];
  for (let i = 0; i < n; i++) {
    const y = -h / 2 + LOG * (i + 0.5), raw = (f, s) => f[1] === undefined ? 0 : s;
    const skins = back ? [logSkin(inner[0], inner[1], -0.1, 0, raw(inner, -1)), logSkin(back[0], back[1], 0, 0.1, raw(back, 1))]
      : [logSkin(inner[0], inner[1], -0.1, 0.1, raw(inner, -1))];
    L.push(strip(I4, 0, y, 0, w, LOG, 0.2, { role: 'load', hard: 1.35, skins }));
    if (outer) L.push(strip(I4, 0, y + LOG / 2, 0.085, w, 0.035, 0.04, { role: 'tile', hard: 0.05, hidden: 1,
      skins: [{ mat: 'kuori', color: 0xb6bf7c, whole: 1, key: 'sammal', make: l => box(l, 0.035, 0.04, { c: 0.012, grain: 0 }) }] }));
  }
  if (outer) {
    const nb = Math.max(1, Math.round(w / 0.24)), bw = w / nb;
    for (let i = 0; i < nb; i++) {
      const y = w / 2 - bw * (i + 0.5);
      L.push(strip(UP, 0, y, 0.114, h, bw, 0.024, { hard: 0.32, skins: [board('punaW', undefined, bw, 0.024, { raw: 1 })] }));
      L.push(strip(UP, 0, y, 0.139, h, 0.055, 0.028, { hard: 0.16, skins: [board('punaW', undefined, 0.055, 0.028, { c: 0.004, raw: 1 })] }));
    }
    if (trim) L.push(strip(I4, 0, -h / 2 + 0.055, 0.165, w, 0.11, 0.05, { hard: 0.2, skins: [board('punaW', undefined, 0.11, 0.05, { c: 0.004, raw: 1 })] }));
  }
  if (inner[2]) {
    const bh = inner[2], nb = Math.max(1, Math.round(w / 0.16)), bw = w / nb;
    for (let i = 0; i < nb; i++) L.push(strip(UP, -h / 2 + bh / 2, w / 2 - bw * (i + 0.5), -0.112, bh, bw, 0.02, { hard: 0.2, skins: [beaded(inner[3], bw, -1)] }));
    L.push(strip(I4, 0, -h / 2 + bh - 0.02, -0.13, w, 0.05, 0.035, { hard: 0.2, skins: [board('maaliW', inner[3], 0.05, 0.035, { c: 0.008, raw: -1 })] }));
  }
  const e = V(w / 2 - 0.01, h / 2 - 0.01, 0.12), a = V().setFromMatrixPosition(m), q = new THREE.Quaternion().setFromRotationMatrix(m);
  e.applyQuaternion(q); e.set(Math.abs(e.x), Math.abs(e.y), Math.abs(e.z));
  return addChunk({
    m, strips: L, half: [w / 2, h / 2, outer ? 0.14 : 0.11], off: [0, 0, outer ? 0.015 : 0], kind: 'wall', hp: 1.8, pal, sound: 'wood',
    vox: voxBox(a.clone().sub(e), a.clone().add(e), pal), chip: outer ? 0xb0452e : 0x9a6238,
  });
}

/* ---------- windows ---------- */
const stick = (F, x, y, z, l, w, t, color, o = {}) => strip(F, x, y, z, l, w, t, {
  role: 'stick', hard: o.hard ?? 0.22, anchor: o.anchor, skins: [board(o.mat || 'maaliW', color, w, t, { c: o.c ?? 0.005 })],
});
const across = (x, y, z, l, w, t, c, o) => stick(I4, x, y, z, l, w, t, c, o);
const upright = (x, y, z, l, w, t, c, o) => stick(UP, y, -x, z, l, w, t, c, o);
/** All the joinery of a window. panes: [x, y, w, h] each; tr: height of the transom. */
export function windowStrips(w, h, tr, panes, { color, inside, up }) {
  const L = [], z = 0.05, cw = 0.17, A = { anchor: 1 }, red = { anchor: 1, mat: 'punaW' };
  for (const s of [-1, 1]) {
    L.push(upright(s * (w / 2 - 0.025), 0, 0, h, 0.05, 0.24, color, { anchor: 1, hard: 0.7 }), across(0, s * (h / 2 - 0.025), 0, w - 0.1, 0.05, 0.24, color, { anchor: 1, hard: 0.7 }));
    L.push(upright(s * (w / 2 + cw / 2 - 0.07), -0.02, 0.165, h + 0.24, cw, 0.045, color, { anchor: 1, hard: 0.3 }));
    if (!up) L.push(upright(s * (w / 2 + 0.025), 0, -0.128, h + 0.16, 0.11, 0.03, inside, A));
  }
  L.push(across(0, h / 2 + 0.03, 0.163, w - 0.06, 0.14, 0.04, color, A), across(0, -h / 2 - 0.03, 0.163, w - 0.06, 0.12, 0.04, color, A));
  L.push(stick(mul(mat(0, h / 2 + 0.14, 0.215, 0.2), FLAT_X), 0, 0, 0, w + 0.42, 0.17, 0.028, undefined, red), across(0, h / 2 + 0.11, 0.175, w + 0.36, 0.05, 0.03, undefined, red));
  if (!up) {
    L.push(across(0, h / 2 + 0.03, -0.13, w + 0.2, 0.12, 0.035, inside, A));
    L.push(stick(mul(mat(0, -h / 2, -0.21), FLAT_X), 0, 0, 0, w + 0.24, 0.26, 0.04, inside, { anchor: 1, hard: 0.4 }));
  }
  L.push(across(0, tr, z, w - 0.09, 0.07, 0.07, color, { hard: 0.3, c: 0.008 }), upright(0, (tr - h / 2) / 2, z, tr + h / 2 - 0.04, 0.07, 0.06, color, { hard: 0.3, c: 0.008 }));
  for (const [x, y, pw, ph] of panes) for (const s of [-1, 1]) {
    L.push(across(x, y + s * ph / 2, z, pw + 0.03, 0.03, 0.045, color, { hard: 0.12 }), upright(x + s * pw / 2, y, z, ph, 0.03, 0.045, color, { hard: 0.12 }));
  }
  return L;
}

/* ---------- floor between the storeys ---------- */
/** size: side of the square piece; beam: colour of the log beam under it, or null; tint: colour of the ceiling boards. */
export function deckCell(m, size, tint, beam) {
  const L = [], n = 4, bw = size / n, joist = { mat: 'hirsim', color: 0xb8946a, key: 'niska', make: l => box(l, 0.1, 0.2, { c: 0.008, grain: 0 }) };
  for (let i = 0; i < n; i++) {
    const p = -size / 2 + bw * (i + 0.5);
    L.push(strip(FLAT_X, 0, p, 0.13, size, bw, 0.03, { hard: 0.5, skins: [board('hirsimW', tint, bw, 0.03, { c: 0.002 })] }));
    L.push(strip(FLAT_X, 0, p, -0.135, size, bw, 0.03, { hard: 0.28, skins: [board('hirsimW', tint, bw, 0.03, { c: 0.004 })] }));
  }
  for (const p of [-size / 4, size / 4]) L.push(strip(FLAT_Z, 0, p, 0, size, 0.1, 0.2, { role: 'load', hard: 1.4, hidden: 1, skins: [joist] }));
  for (const p of [-0.24, 0.24]) for (const q of [-0.24, 0.24]) { // sand and wood waste between the joists
    L.push(strip(FLAT_X, p, q, -0.07, 0.4, 0.4, 0.08, { role: 'tile', hard: 0.12, hidden: 1,
      skins: [{ mat: 'rappaus', color: 0x8d7457, crumb: 0x8d7457, key: 'tayte', make: l => box(l, 0.4, 0.08, { c: 0.03, grain: 0, tu: 0.6, tv: 0.6 }) }] }));
  }
  if (beam) L.push(strip(I4, 0, -0.27, 0, size, 0.24, 0.17, { role: 'load', hard: 2, skins: [{ mat: 'hirsiW', color: beam, key: 'palkki', make: l => logGeo(l, 0.24, -0.085, 0.085, 0.02) }] }));
  const x = m.elements[12], z = m.elements[14], pal = beam ? 8 : 6;
  return addChunk({
    m, strips: L, half: [size / 2, 0.145, size / 2], kind: 'ceil', hp: 1.4, pal, chip: 0x6b4a34, sound: 'wood',
    vox: voxBox(V(x - 0.45, 3.5, z - 0.45), V(x + 0.45, 3.7, z + 0.45), pal),
  });
}

/* ---------- roof ---------- */
const TILE = 0x6f4a3e, LATH = 0x8a6a4c;
/** One slope piece: tiles, battens, boards and a rafter. x runs along the eave, z down the slope, y out. */
export function roofCell(m, w, l, pal = 9) {
  const L = [], nx = Math.max(1, Math.round(w / 0.24)), nz = Math.max(1, Math.round(l / 0.36)), tw = w / nx, tl = l / nz, nb = 4;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const make = () => tileGeo(tw, tl).rotateX(PI / 2);
    L.push(strip(FLAT_X, -w / 2 + tw * (i + 0.5), l / 2 - tl * (j + 0.5), 0.005, tw, tl, 0.05, { role: 'tile', hard: 0.3,
      skins: [{ mat: 'tiili', color: TILE, whole: 1, density: 1700, key: `tt${n3(tw)}_${n3(tl)}`, make }] }));
  }
  for (let j = 0; j < 3; j++) L.push(strip(FLAT_X, 0, -l / 2 + l / 3 * (j + 0.5), 0.02, w, 0.05, 0.022, { hard: 0.2, hidden: 1, skins: [board('puu', LATH, 0.05, 0.022)] }));
  for (let j = 0; j < nb; j++) L.push(strip(FLAT_X, 0, -l / 2 + l / nb * (j + 0.5), 0, w, l / nb, 0.022, { hard: 0.25, skins: [board('puuW', LATH, l / nb, 0.022)] }));
  L.push(strip(FLAT_Z, 0, 0, -0.07, l, 0.07, 0.12, { role: 'load', hard: 1.1, skins: [board('puuW', LATH, 0.07, 0.12, { c: 0.004 })] }));
  const vs = new Set(), p = V(), G = W.G;
  for (let i = -6; i <= 6; i++) for (let j = -14; j <= 14; j++) for (const dy of [0, -0.12]) {
    p.set(i / 12.2 * w, dy, j / 28.2 * l).applyMatrix4(m);
    const a = Math.floor((p.x - G.x) / G.v), b = Math.floor((p.y - G.y) / G.vy), c = Math.floor((p.z - G.z) / G.v);
    if (a >= 0 && b >= 0 && c >= 0 && a < G.nx && b < G.ny && c < G.nz) vs.add(a + G.nx * (b + G.ny * c));
  }
  return addChunk({ m, strips: L, half: [w / 2, 0.06, l / 2], kind: 'roof', hp: 1.2, pal, vox: addVox([...vs], pal), sound: 'tile', dust: 0x9a7f72, chip: 0x7a5044 });
}
export { TU };
