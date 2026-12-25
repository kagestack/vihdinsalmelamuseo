// Shared state of the breakable world and the small helpers every part of it uses
import * as THREE from 'three';
import R from 'rapier';
import { batch, col, G, gi } from './core.js';
export { R };

/* ---------- collision groups ---------- */
export const GR = { STATIC: 1, FRAG: 2, SMALL: 4, PLAYER: 8, CAR: 16, PROP: 32 };
export const grp = (m, f) => (m << 16) | f;
export const F = {
  stat: grp(GR.STATIC, 0xffff),
  floor: grp(GR.STATIC, 0xffff & ~GR.CAR),
  prop: grp(GR.PROP, 0xffff),
  frag: grp(GR.FRAG, GR.STATIC | GR.FRAG | GR.CAR | GR.PROP),
  small: grp(GR.SMALL, GR.STATIC | GR.CAR),
};

export const W = {
  phys: null, scene: null, events: null, G,
  ents: new Map(), // collider handle -> entity
  chunks: [], props: [], panes: [], frags: [], ice: [],
  dyn: new Set(), broken: 0, maxFrags: 620, time: 0,
  dirty: false, vox: null, voxCount: null, supportAt: 0,
};

export async function initWorld(scene) {
  await R.init();
  W.phys = new R.World({ x: 0, y: -9.81, z: 0 });
  W.phys.numSolverIterations = 4;
  W.scene = scene;
  W.events = new R.EventQueue(true);
  W.vox = new Uint8Array(G.nx * G.ny * G.nz);
  W.voxCount = new Uint8Array(W.vox.length);
  return R;
}

/* ---------- maths ---------- */
export const rnd = Math.random;
export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
export const ONE = V(1, 1, 1);
export const I4 = new THREE.Matrix4();
export const mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);
export const mul = (a, b) => new THREE.Matrix4().multiplyMatrices(a, b);
/** Move a geometry; its texture coordinates stay as they were. */
export const T = (g, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(mat(x, y, z, rx, ry, rz));

/* ---------- light volume: which voxels are filled, and with what colour ---------- */
export const PAL = [
  [0, 0, 0], [0.40, 0.11, 0.07], [0.30, 0.17, 0.09], [0.40, 0.33, 0.25], [0.72, 0.70, 0.64], [0.10, 0.22, 0.32],
  [0.46, 0.27, 0.12], [0.50, 0.50, 0.40], [0.22, 0.15, 0.11], [0.30, 0.22, 0.18], [0.40, 0.38, 0.35],
  // 11 pink, 12 yellow, 13 ochre, 14 blue-grey paper, 15 peach paper, 16 pale green board, 17 floor paint, 18 olive
  [0.62, 0.41, 0.30], [0.62, 0.41, 0.09], [0.55, 0.33, 0.11], [0.43, 0.48, 0.48], [0.63, 0.47, 0.33],
  [0.66, 0.66, 0.48], [0.36, 0.17, 0.07], [0.36, 0.36, 0.22],
];
export function voxBox(min, max, p) {
  const out = [], e = 1e-3;
  const lo = (a, g, v) => Math.ceil((a - g) / v - 0.5 - e), hi = (a, g, v) => Math.floor((a - g) / v - 0.5 + e);
  const x0 = Math.max(0, lo(min.x, G.x, G.v)), x1 = Math.min(G.nx - 1, hi(max.x, G.x, G.v));
  const y0 = Math.max(0, lo(min.y, G.y, G.vy)), y1 = Math.min(G.ny - 1, hi(max.y, G.y, G.vy));
  const z0 = Math.max(0, lo(min.z, G.z, G.v)), z1 = Math.min(G.nz - 1, hi(max.z, G.z, G.v));
  for (let k = z0; k <= z1; k++) for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) out.push(i + G.nx * (j + G.ny * k));
  return addVox(out, p);
}
export function addVox(list, p) {
  for (const i of list) { W.vox[i] = p; W.voxCount[i]++; }
  return list;
}
const cleared = [];
let whole = null;
/** Empty some of the voxels of a piece (all of them by default). */
export function clearVox(ent, list = ent.vox) {
  if (!ent.vox) return;
  whole ??= { vox: W.vox.slice(), count: W.voxCount.slice() }; // nothing has broken before this
  ent.voxGone = ent.voxGone || new Set();
  for (const i of list) {
    if (ent.voxGone.has(i)) continue;
    ent.voxGone.add(i);
    if (--W.voxCount[i] === 0) { W.vox[i] = 0; cleared.push(i); W.dirty = true; }
  }
}
export function flushVox() {
  if (!W.dirty || !gi.worker || W.time - (W.giAt || -9) <= 0.5) return;
  W.dirty = false; W.giAt = W.time;
  if (cleared.length) gi.worker.postMessage({ clear: cleared.splice(0) });
}
export function resetVox() {
  cleared.length = 0; W.dirty = false;
  if (whole) { W.vox.set(whole.vox); W.voxCount.set(whole.count); }
  gi.worker?.postMessage({ occ: W.vox.slice() });
}

/* ---------- drawn pieces: one instance in a batch ---------- */
const m4 = new THREE.Matrix4();
export function part(matKey, key, make, local, color) {
  const b = batch(matKey, W.scene);
  return { b, geo: b.geo(key, make), local, color: color?.isColor ? color : col(color), id: -1, matKey, key, make };
}
export function show(p, m) {
  m4.multiplyMatrices(m, p.local);
  if (p.id < 0) p.id = p.b.put(p.geo, m4, p.color); else p.b.setMatrixAt(p.id, m4);
}
export function hide(p) {
  if (p.id >= 0) { p.b.deleteInstance(p.id); p.id = -1; }
}
export function swapGeo(p, key, make) {
  p.geo = p.b.geo(key, make);
  if (p.id >= 0) p.b.setGeometryIdAt(p.id, p.geo);
}
const bv = V(), bq = new THREE.Quaternion(), bm = new THREE.Matrix4();
export function bodyMatrix(e, out = bm) {
  const t = e.body.translation(), r = e.body.rotation();
  return out.compose(bv.set(t.x, t.y, t.z), bq.set(r.x, r.y, r.z, r.w), ONE);
}

/** Velocity for a piece thrown by a blow: away from the point, along the blow. */
export function burst(p, vel, o = {}) {
  const s = o.push ?? 1.4, k = {
    x: (vel?.x || 0) * (0.45 + rnd() * 0.75) + (rnd() - 0.5) * 1.2,
    y: (vel?.y || 0) * 0.7 + rnd() * 1.3,
    z: (vel?.z || 0) * (0.45 + rnd() * 0.75) + (rnd() - 0.5) * 1.2,
  };
  if (o.from) {
    const dx = p.x - o.from.x, dy = p.y - o.from.y, dz = p.z - o.from.z, l = Math.hypot(dx, dy, dz) + 0.25;
    k.x += dx / l * s; k.y += dy / l * s; k.z += dz / l * s;
  }
  return k;
}
/** Share of the debris limit in use; new pieces get fewer and simpler from here on. */
export const crowded = (k = 0.75) => W.dyn.size > W.maxFrags * 0.72 * k;
