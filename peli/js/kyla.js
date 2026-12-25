// The real village around the museum: streams houses and roadside things in and out round the car or the player
import * as THREE from 'three';
import { M } from './core.js';
import { W } from './world.js';
import { Shape, initVillageMaterial, initBatches } from './kyla-aine.js';
import { PRINTS, toLocal, toWorld } from './kyla-kartta.js';
import { plan, SKIP } from './kyla-talot.js';
import { drawWall, drawGable, drawRoof, drawRamp } from './kyla-osat.js';
import { Standing, drag } from './kyla-rikki.js';
import { signTexture } from './kyla-kyltit.js';
import { kind } from './kyla-tavarat.js';
import './kyla-piha.js';
import { planThings, THINGS, WIRES } from './kyla-paikat.js';
import { Square, awaken, rest, restore, real } from './kyla-ruudut.js';

const now = () => performance.now();
let scene, far, view = 140;
/** Everything that is built and dropped by distance: houses and squares of small things. */
const homes = [], squares = [];
export const stats = { ms: 0, peak: 0, jobs: 0 };

/* ---------- one building ---------- */
const at = new THREE.Matrix4(), T = new THREE.Matrix4();
function* draw(P, s, lod) {
  const isFar = lod > 0;
  for (const w of P.walls) { drawWall(s, w, isFar); if (!isFar) yield; }
  for (const g of P.gables) drawGable(s, g, isFar);
  yield;
  for (const r of P.roofs) if (!isFar || !r.small) drawRoof(s, r, isFar);
  yield;
  for (const p of P.stat) if (!isFar || !p.loose) s.add(p.g, p.m, p.c);
  for (const b of P.bits) {
    if (isFar && !b.stone) continue;
    for (const p of b.parts) s.add(p.g, at.multiplyMatrices(b.m || T.makeTranslation(...b.at), p.m), p.c);
  }
  extras(P, s, isFar);
}
function extras(P, s, isFar) {
  for (const r of P.ramps) drawRamp(s, r);
  if (P.flat) flatRoof(P, s, isFar);
}
function flatRoof(P, s, isFar) { // felt inside a low parapet
  const { pts, y } = P.flat, felt = [0.075, 0.075, 0.08], edge = [0.8, 0.79, 0.74];
  for (const t of THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), [])) {
    const [a, b, d] = t.map(i => pts[i]), up = (b[0] - a[0]) * (d[1] - a[1]) - (b[1] - a[1]) * (d[0] - a[0]) < 0;
    const q = (up ? [a, b, d] : [a, d, b]).map(p => [p[0], y - 0.25, p[1]]); s.quad(q[0], q[1], q[2], q[2], 11, felt);
  }
  pts.forEach((a, i) => {
    const b = pts[(i + 1) % pts.length], l = Math.hypot(b[0] - a[0], b[1] - a[1]), m = new THREE.Matrix4().makeRotationY(-Math.atan2(b[1] - a[1], b[0] - a[0]));
    s.box(l + 0.1, isFar ? 0.12 : 0.1, 0.34, 0, 0, 0, 9, edge, { m: m.setPosition((a[0] + b[0]) / 2, y + 0.03, (a[1] + b[1]) / 2) });
    if (!isFar) s.quad([b[0], y - 0.26, b[1]], [a[0], y - 0.26, a[1]], [a[0], y, a[1]], [b[0], y, b[1]], 7, edge);
  });
}
class Home {
  constructor(f) { this.f = f; this.gone = new Set(); this.mesh = null; this.near = null; this.want = this.have = 0; this.d = 1e9; this.far = -1; }
  get P() { return this.plan || (this.plan = plan(this.f)); }
  dist(x, z) {
    const f = this.f, dx = Math.abs(x - f.x), dz = Math.abs(z - f.z); if (dx > 260 || dz > 260) return dx + dz;
    const [a, b] = toLocal(f, x, z); return Math.hypot(Math.max(0, Math.abs(a) - f.w / 2), Math.max(0, Math.abs(b) - f.d / 2));
  }
  aim(d) { // 0 far, 1 one mesh, 2 in pieces
    this.d = d; const close = this.near ? 24 : 13;
    this.want = d < close || this.near?.checkAt ? 2 : d < view + (this.have ? 25 : 0) ? 1 : 0;
  }
  *work() {
    const { want } = this;
    if (want === 2 && !this.near) {
      if (!this.mesh) yield* this.toMesh();
      this.near = new Standing(this.P, this.gone); yield* this.near.build(); this.mesh.visible = false; this.have = 2;
    } else if (want < 2 && this.near) { // back to one mesh, with the holes that were made
      const n = this.near; if (n.note() || !this.mesh) yield* this.toMesh();
      this.mesh.visible = true; this.near = null; this.have = 1; yield* n.remove();
    } else if (want === 1 && !this.mesh) { yield* this.toMesh(); this.have = 1; }
    else if (want === 0 && this.mesh) { this.drop(); this.have = 0; } else this.have = want;
  }
  *toMesh() {
    const P = this.P, s = new Shape(); yield;
    if (this.gone.size) {
      const l = Standing.standing(P, this.gone); yield;
      for (let i = 0; i < l.length; i++) { s.add(l[i].g, l[i].m, l[i].c); if (i % 40 === 39) yield; }
      extras(P, s, false);
    } else yield* draw(P, s, 0);
    const g = s.done(); g.computeBoundingSphere(); yield;
    this.drop(); const m = this.mesh = new THREE.Mesh(g, M.kyla);
    m.matrixAutoUpdate = false; m.matrix.copy(P.m); m.matrixWorldNeedsUpdate = true; m.receiveShadow = m.castShadow = true;
    m.visible = !this.near?.done; scene.add(m); far.setVisibleAt(this.far, false);
  }
  drop() {
    if (!this.mesh) return;
    scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh = null;
    far.setVisibleAt(this.far, true); if (!this.near) this.plan = null;
  }
  reset() {
    if (this.near) { this.near.reset(); if (this.mesh) { this.drop(); far.setVisibleAt(this.far, false); } }
    else if (this.gone.size && this.mesh) { this.drop(); this.have = 0; }
    this.gone.clear();
  }
}

/* ---------- streaming ---------- */
Square.prototype.aim = function (d) { this.d = d; this.want = d < this.reach + (this.have ? 30 : 0) ? 1 : 0; };
Square.prototype.work = function* () { const { want } = this; if (want && !this.on) yield* this.bake(scene); else if (!want && this.on) this.drop(); this.have = want; };
let job = null, scan = 0;
const me = { x: 0, z: 0, vx: 0, vz: 0, on: false }, all = [];
/** Distance now or along the way ahead, whichever is least. */
const reach = (o, a, b, x = me.x, z = me.z) => Math.min(o.dist(x, z), o.dist(x + me.vx * a, z + me.vz * a), o.dist(x + me.vx * b, z + me.vz * b));
const rank = o => (o.want === 2 ? 0 : o.want < o.have ? 400 : 80) + o.d * (o.size > 200 ? 0.3 : 1);
function next() {
  let best = null, r = 1e9;
  for (const o of all) if (o.want !== o.have) { const k = rank(o); if (k < r) { r = k; best = o; } }
  return best;
}
/** Do queued work until the time is up. */
function run(ms) {
  const t0 = now();
  do {
    if (!job) { const o = next(); if (!o) break; job = o.work(); stats.jobs++; }
    if (job.next().done) job = null;
  } while (now() - t0 < ms);
}
/** Small things: real ones where something could touch them. */
function touchable(ms) {
  const t0 = now(), v = Math.hypot(me.vx, me.vz), ax = me.x + me.vx * 0.45, az = me.z + me.vz * 0.45, bx = me.x + me.vx * 0.9, bz = me.z + me.vz * 0.9;
  const near = e => { const r = e.r ??= kind(e.name).r; return Math.min(Math.hypot(e.x - me.x, e.z - me.z) - 9, v > 3 ? Math.min(Math.hypot(e.x - ax, e.z - az), Math.hypot(e.x - bx, e.z - bz)) - 6 : 99) - r; };
  for (const e of real) { const d = near(e); if (d > 8) { rest(e, d); if (now() - t0 > ms) return; } }
  for (const s of squares) {
    if (!s.on || s.dist(me.x, me.z) > 16 + v) continue;
    for (const e of s.items) if (!e.real && !e.gone && near(e) < 0) { awaken(e); if (now() - t0 > ms) return; }
  }
}

export async function buildVillage(sc, q = 1) {
  scene = sc; view = [95, 140, 190][q];
  await initVillageMaterial(signTexture); initBatches(scene);
  const shapes = [], tops = new Map(), info = new Map(); let verts = 0, idx = 0;
  for (const f of PRINTS) {
    if (SKIP.has(f.i)) continue;
    const h = new Home(f), P = h.P, s = new Shape(); for (const _ of draw(P, s, 1)); // eslint-disable-line no-unused-vars
    const g = s.done(); verts += g.attributes.position.count; idx += g.index.count; shapes.push([h, g, P.m]);
    tops.set(f.i, P.y + P.st.H); info.set(f.i, { out: P.out, door: P.doors[0]?.x !== undefined && P.doors[0].w.side === P.front ? doorAt(P) : null, gate: gateAt(P) });
    h.plan = null; homes.push(h);
  }
  far = new THREE.BatchedMesh(shapes.length, verts, idx, M.kyla); far.sortObjects = false; far.frustumCulled = false; far.receiveShadow = true; scene.add(far);
  for (const [h, g, m] of shapes) { h.far = far.addInstance(far.addGeometry(g)); far.setMatrixAt(h.far, m); g.dispose(); }
  planThings(tops, info); sort(q); all.push(...homes, ...squares);
  stats.far = [shapes.length, verts, idx / 3]; stats.things = THINGS.length;
}
const doorAt = P => new THREE.Vector3(P.doors[0].x, 0, 0).applyMatrix4(P.doors[0].w.m).x;
function gateAt(P) { // middle of the garage door and the way out of it, in the world
  const g = P.gates[0]; if (!g) return null;
  const e = g.w.m.elements, a = new THREE.Vector3(g.x, 0, 0).applyMatrix4(g.w.m), [x, z] = toWorld(P.f, a.x, a.z), [x1, z1] = toWorld(P.f, a.x + e[8], a.z + e[10]);
  return [x, z, x1 - x, z1 - z];
}
function sort(q) { // things into squares; poles in bigger ones seen from further away
  const map = new Map(), square = (x, z, big) => {
    const size = big ? 240 : 90, k = `${big ? 1 : 0},${Math.floor(x / size)},${Math.floor(z / size)}`; let s = map.get(k);
    if (!s) { map.set(k, s = new Square(size, big ? [380, 550, 750][q] : [100, 150, 210][q])); squares.push(s); } return s;
  };
  for (const e of THINGS) square(e.x, e.z, e.big).add(e);
  for (const w of WIRES) { w.square = w.a.square; w.square.wires.push(w); }
}
/** Every frame with the position of the car or the player. */
export function stepVillage(x, z, dt) {
  const t0 = now();
  if (!me.on || Math.hypot(x - me.x, z - me.z) > 30) { me.on = true; me.vx = me.vz = 0; }
  else if (dt > 0) { const k = Math.min(1, dt * 6); me.vx += ((x - me.x) / dt - me.vx) * k; me.vz += ((z - me.z) / dt - me.vz) * k; }
  me.x = x; me.z = z;
  for (let i = Math.ceil(all.length / 6); i--;) { scan = (scan + 1) % all.length; all[scan].aim(reach(all[scan], 0.6, 1.3)); }
  for (const h of homes) h.near?.step();
  if (drag.k < 1 && W.car) { // broken masonry takes the speed away
    const l = W.car.b.linvel(); W.car.b.setLinvel({ x: l.x * drag.k, y: l.y, z: l.z * drag.k }, true); drag.k = 1;
  }
  touchable(1); run(Math.max(0.3, 2 - (now() - t0)));
  stats.ms = now() - t0; stats.peak = Math.max(stats.peak, stats.ms);
}
/** Everything round (x, z) at once: before the game begins and after a long jump. */
export function settleVillage(x, z) {
  Object.assign(me, { x, z, vx: 0, vz: 0, on: true });
  for (let i = 0; i < 900; i++) { for (const o of all) o.aim(o.dist(x, z)); if (!job && !next()) break; run(40); }
  for (let i = 0; i < 40; i++) touchable(20);
}
/** After resetWorld: every broken house and thing whole again. */
export function resetVillage() { for (const h of homes) h.reset(); restore(THINGS); }
export const test = { homes, squares, real, THINGS, WIRES, me };
