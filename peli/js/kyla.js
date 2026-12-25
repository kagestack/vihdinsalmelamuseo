// The real village around the museum: streams buildings, signs, poles and yards in and out round the car or the player
import * as THREE from 'three';
import { M } from './core.js';
import { W } from './world.js';
import { Shape, initVillageMaterial, initBatches } from './kyla-aine.js';
import { PRINTS, toLocal } from './kyla-kartta.js';
import { plan, SKIP } from './kyla-talot.js';
import { drawWall, drawGable, drawRoof, drawRamp } from './kyla-osat.js';
import { Standing, drag } from './kyla-rikki.js';

const now = () => performance.now();
let scene, far, view = 140; const homes = [];
export const stats = { ms: 0, peak: 0, jobs: 0 };

/* ---------- one building ---------- */
const at = new THREE.Matrix4(), I4 = new THREE.Matrix4();
function* draw(P, s, lod) {
  const isFar = lod > 0;
  for (const w of P.walls) { drawWall(s, w, isFar); if (!isFar) yield; }
  for (const g of P.gables) drawGable(s, g, isFar); yield;
  for (const r of P.roofs) if (!isFar || !r.small) drawRoof(s, r, isFar); yield;
  for (const p of P.stat) if (!isFar || !p.loose) s.add(p.g, p.m, p.c);
  for (const b of P.bits) if (!isFar || b.stone) for (const p of b.parts) s.add(p.g, at.multiplyMatrices(b.m || I4.makeTranslation(...b.at), p.m), p.c);
  for (const r of P.ramps) drawRamp(s, r);
  if (P.flat) flatRoof(P, s, isFar);
}
function flatRoof(P, s, isFar) { // felt inside a low parapet
  const { pts, y } = P.flat, tri = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), []), c = [0.075, 0.075, 0.08], e = [0.8, 0.79, 0.74];
  for (const t of tri) { const [a, b, d] = t.map(i => pts[i]), up = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0, q = (up ? [a, b, d] : [a, d, b]).map(p => [p[0], y - 0.25, p[1]]); s.quad(q[0], q[1], q[2], q[2], 11, c); }
  pts.forEach((a, i) => { const b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]); s.box(l + 0.1, isFar ? 0.12 : 0.1, 0.34, 0, 0, 0, 9, e, { m: new THREE.Matrix4().makeRotationY(-Math.atan2(b[1] - a[1], b[0] - a[0])).setPosition((a[0] + b[0]) / 2, y + 0.03, (a[1] + b[1]) / 2) }); if (!isFar) s.quad([b[0], y - 0.26, b[1]], [a[0], y - 0.26, a[1]], [a[0], y, a[1]], [b[0], y, b[1]], 7, e); });
}
class Home {
  constructor(f) { this.f = f; this.gone = new Set(); this.mesh = null; this.near = null; this.want = 0; this.have = 0; this.far = -1; }
  get P() { return this.plan || (this.plan = plan(this.f)); }
  dist(x, z) { const [a, b] = toLocal(this.f, x, z), { w, d } = this.f; return this.f.b.big ? 0 : Math.hypot(Math.max(0, Math.abs(a) - w / 2), Math.max(0, Math.abs(b) - d / 2)); }
  *toMesh() {
    const P = this.P, s = new Shape(); yield;
    if (this.gone.size) { const l = Standing.standing(P, this.gone); yield; for (let i = 0; i < l.length; i++) { s.add(l[i].g, l[i].m, l[i].c); if (i % 40 === 39) yield; } for (const r of P.ramps) drawRamp(s, r); if (P.flat) flatRoof(P, s, false); } else yield* draw(P, s, 0);
    const g = s.done(); yield; this.drop(); g.computeBoundingSphere(); const m = this.mesh = new THREE.Mesh(g, M.kyla); m.matrixAutoUpdate = false; m.matrix.copy(P.m); m.matrixWorldNeedsUpdate = true; m.receiveShadow = true; m.castShadow = true;
    m.visible = !this.near?.done; scene.add(m); far.setVisibleAt(this.far, false);
  }
  drop() { if (this.mesh) { scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null; } }
  *toNear() { const n = this.near = new Standing(this.P, this.gone); yield* n.build(); if (this.mesh) this.mesh.visible = false; }
  *leave() { // back to one mesh, with the holes that were made
    const n = this.near, hurt = n.note(); if (hurt || !this.mesh) yield* this.toMesh(); this.mesh.visible = true; this.near = null; yield* n.remove();
  }
  *toFar() { this.drop(); far.setVisibleAt(this.far, true); this.plan = null; }
}

/* ---------- streaming ---------- */
let job = null, scan = 0; const from = { x: 0, z: 0, vx: 0, vz: 0, on: false };
function wish(h, x, z) {
  const v = from, near = Math.min(h.dist(x, z), h.dist(x + v.vx * 0.6, z + v.vz * 0.6), h.dist(x + v.vx * 1.3, z + v.vz * 1.3)); h.d = near;
  const mid = view + (h.have ? 25 : 0), close = h.near ? 24 : 13; h.want = near < close ? 2 : near < mid ? 1 : 0; if (h.near && h.near.checkAt) h.want = 2;
}
function* work(h) {
  h.busy = true;
  if (h.want === 2 && !h.near) { if (!h.mesh) yield* h.toMesh(); yield* h.toNear(); h.have = 2; }
  else if (h.want < 2 && h.near) { yield* h.leave(); h.have = 1; }
  else if (h.want === 1 && !h.mesh) { yield* h.toMesh(); h.have = 1; }
  else if (h.want === 0 && h.mesh) { yield* h.toFar(); h.have = 0; }
  h.busy = false;
}
const rank = h => (h.want === 2 ? 0 : h.want < h.have ? 500 : 100) + h.d;
function next() {
  let best = null; for (const h of homes) if (h.want !== h.have && (!best || rank(h) < rank(best))) best = h; return best;
}
/** Do queued work until the time is up. */
function run(ms) {
  const t0 = now(); do { if (!job) { const h = next(); if (!h) break; job = work(h); stats.jobs++; } if (job.next().done) job = null; } while (now() - t0 < ms);
}

export async function buildVillage(sc, q = 1) {
  scene = sc; view = [95, 140, 190][q]; await initVillageMaterial(new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)); initBatches(scene);
  const shapes = []; let verts = 0, idx = 0;
  for (const f of PRINTS) { if (SKIP.has(f.i)) continue; const h = new Home(f), s = new Shape(); for (const _ of draw(h.P, s, 1)); const g = s.done(); verts += g.attributes.position.count; idx += g.index.count; shapes.push([h, g, h.P.m]); h.plan = null; homes.push(h); }
  far = new THREE.BatchedMesh(shapes.length, verts, idx, M.kyla); far.sortObjects = false; far.frustumCulled = false; far.receiveShadow = true; scene.add(far);
  for (const [h, g, m] of shapes) { h.far = far.addInstance(far.addGeometry(g)); far.setMatrixAt(h.far, m); g.dispose(); }
  stats.far = [shapes.length, verts, idx / 3];
}
export function stepVillage(x, z, dt) {
  const t0 = now(); if (!from.on || Math.hypot(x - from.x, z - from.z) > 30) { from.on = true; from.vx = from.vz = 0; } else if (dt > 0) { const k = Math.min(1, dt * 6); from.vx += ((x - from.x) / dt - from.vx) * k; from.vz += ((z - from.z) / dt - from.vz) * k; }
  from.x = x; from.z = z; const n = homes.length, part = Math.ceil(n / 6); for (let i = 0; i < part; i++) { scan = (scan + 1) % n; wish(homes[scan], x, z); }
  for (const h of homes) if (h.near) h.near.step();
  if (drag.k < 1 && W.car) { const l = W.car.b.linvel(); W.car.b.setLinvel({ x: l.x * drag.k, y: l.y, z: l.z * drag.k }, true); drag.k = 1; }
  run(2); stats.ms = now() - t0; stats.peak = Math.max(stats.peak, stats.ms);
}
/** Everything round (x, z) at once, for the start and for tests. */
export function settle(x, z) { from.x = x; from.z = z; from.vx = from.vz = 0; for (const h of homes) wish(h, x, z); for (let i = 0; i < 400 && (job || next()); i++) { run(50); for (const h of homes) wish(h, x, z); } }
export function resetVillage() { for (const h of homes) { h.near?.reset(); if (h.gone.size || (h.mesh && h.near)) { h.gone.clear(); if (!h.near && h.mesh) { h.drop(); h.have = 0; far.setVisibleAt(h.far, true); } else if (h.near && h.mesh) { h.drop(); } } } }
export const test = { homes, from };
