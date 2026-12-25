// Loose pieces: splintered wood, shards, bricks. Old small ones freeze and cost nothing.
import * as THREE from 'three';
import { batch, col } from './core.js';
import { splinter, shatter, shardGeo } from './geo.js';
import { W, R, F, V, ONE, I4, rnd, mat, mul, part, show, hide, burst } from './base.js';

const v = V(), v2 = V(), q = new THREE.Quaternion(), m5 = new THREE.Matrix4();

/** One loose piece. m is its world matrix, half its half size. o.extra: more drawn parts that ride along. */
export function frag(matKey, key, make, m, color, half, o = {}) {
  const small = o.small ?? Math.max(...half) < 0.13;
  const first = part(matKey, key, make, o.scale ? new THREE.Matrix4().makeScale(...o.scale) : I4, color);
  const e = {
    type: 'frag', parts: o.extra ? [first, ...o.extra] : [first], alive: true, born: W.time,
    small, wood: o.wood, dims: half, matKey, sound: o.sound, density: o.density || 480, rest: o.rest ?? 0.12, fit: o.fit ?? 0.92, frozen: false,
  };
  m.decompose(v, q, v2);
  addBody(e, v, q);
  const w = o.spin ?? 5, vel = o.vel;
  if (vel) e.body.setLinvel(vel, true);
  e.body.setAngvel({ x: (rnd() - 0.5) * w, y: (rnd() - 0.5) * w, z: (rnd() - 0.5) * w }, true);
  W.frags.push(e);
  m5.compose(v, q, ONE);
  for (const p of e.parts) show(p, m5);
  return e;
}
function addBody(e, p, r) {
  const d = R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(r).setLinearDamping(0.08).setAngularDamping(0.5);
  const b = W.phys.createRigidBody(d), h = e.dims.map(x => Math.max(x * e.fit, 0.006));
  const c = R.ColliderDesc.cuboid(...h).setDensity(e.density).setFriction(0.75).setRestitution(e.rest)
    .setCollisionGroups(e.small ? F.small : F.frag);
  e.body = b; e.col = W.phys.createCollider(c, b); b.userData = e;
  W.ents.set(e.col.handle, e); W.dyn.add(e);
}
export function removeEnt(e) {
  if (!e.alive) return;
  e.alive = false;
  for (const p of e.parts) hide(p);
  dropBody(e);
}
export function dropBody(e) {
  if (!e.body) return;
  for (let i = 0; i < e.body.numColliders(); i++) W.ents.delete(e.body.collider(i).handle);
  W.phys.removeRigidBody(e.body);
  e.body = null; W.dyn.delete(e);
}

/* ---------- freezing: a piece at rest stays in the picture but leaves the physics ---------- */
const CELL = 2, ice = new Map(), MAXICE = 2600;
const cellOf = (x, z) => Math.floor(x / CELL) + ',' + Math.floor(z / CELL);
function freeze(e) {
  const t = e.body.translation(), r = e.body.rotation();
  e.at = { p: { x: t.x, y: t.y, z: t.z }, r: { x: r.x, y: r.y, z: r.z, w: r.w } };
  dropBody(e);
  m5.compose(v.copy(t), q.copy(r), ONE);
  for (const p of e.parts) show(p, m5);
  e.frozen = true;
  const k = cellOf(t.x, t.z);
  (ice.get(k) || ice.set(k, []).get(k)).push(e);
  W.ice.push(e);
}
/** Whatever lay near a piece that just gave way starts to move again. */
export function thaw(p, r = 1.2) {
  if (!W.ice.length) return;
  for (let x = Math.floor((p.x - r) / CELL); x <= Math.floor((p.x + r) / CELL); x++) for (let z = Math.floor((p.z - r) / CELL); z <= Math.floor((p.z + r) / CELL); z++) {
    const L = ice.get(x + ',' + z);
    if (!L) continue;
    ice.set(x + ',' + z, L.filter(e => {
      if (!e.alive || !e.frozen) return false;
      const a = e.at.p;
      if (a.y < p.y - 0.4 || Math.hypot(a.x - p.x, a.z - p.z) > r) return true;
      if (W.dyn.size > W.maxFrags) return true;
      addBody(e, a, e.at.r); e.frozen = false; e.born = W.time;
      if (!W.frags.includes(e)) W.frags.push(e);
      return false;
    }));
  }
}
let turn = 0;
/** Called every step: freezes what has settled, removes the oldest when there is too much. */
export function trimFrags() {
  const L = W.frags, n = L.length;
  if (!n) return;
  const over = W.dyn.size - W.maxFrags * 0.72, busy = W.dyn.size > W.maxFrags * 0.35;
  let quota = over > 0 ? Math.min(60, over) : 0;
  for (let k = Math.min(n, 60 + (n >> 3)); k > 0; k--) {
    turn = (turn + 1) % n;
    const e = L[turn];
    if (!e.alive || !e.body) continue;
    const age = W.time - e.born;
    if (e.type !== 'frag') { if (quota > 0 && age > 6) { quota -= 4; removeEnt(e); } continue; }
    if (e.body.isSleeping() ? age > (e.small ? 1 : busy ? 3 : 1e9) : quota > 0 && e.small && age > 1.5) {
      if (!e.body.isSleeping()) quota--;
      freeze(e);
    } else if (quota > 0 && age > 5) { quota--; removeEnt(e); }
  }
  if (W.ice.length > MAXICE) for (const e of W.ice.splice(0, 200)) if (e.frozen) removeEnt(e);
  if (W.time % 3 < 0.02) W.frags = L.filter(e => e.alive && !e.frozen);
  if (W.time % 7 < 0.02) W.ice = W.ice.filter(e => e.alive && e.frozen);
}
export function clearDebris() {
  for (const e of W.frags) removeEnt(e);
  for (const e of W.ice) removeEnt(e);
  W.frags.length = 0; W.ice.length = 0; ice.clear();
}

/* ---------- wood ---------- */
const AX = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
const round = (x, n = 25) => Math.max(0.01, Math.round(x * n) / n);
/** Break a wooden box (size w,h,d in frame m) along its longest side. */
export function splitWood(matKey, w, h, d, m, color, vel, o = {}) {
  const s = [[w, 0], [h, 1], [d, 2]].sort((a, b) => b[0] - a[0]);
  const [L, a0] = s[0], [Wd, a1] = s[1], [Th, a2] = s[2];
  const bx = new THREE.Matrix4().makeBasis(AX[a0], AX[a1], AX[a2]);
  if (bx.determinant() < 0) bx.makeBasis(AX[a0], AX[a1], AX[a2].clone().negate());
  plankBits(matKey, L, Wd, Th, mul(m, bx), color, vel, o);
}
/** The same for a board that already lies along local x; wide ones also split along the grain. */
export function plankBits(matKey, L, Wd, Th, base, color, vel, o = {}) {
  const n = o.n || (L > 1.5 ? 3 : L > 0.32 ? 2 : 1), cuts = [0];
  for (let i = 1; i < n; i++) cuts.push((i + (rnd() - 0.5) * 0.45) / n);
  cuts.push(1);
  const along = o.rip && Wd > 0.09 ? 0.35 + rnd() * 0.3 : 0;
  for (let i = 0; i < n; i++) {
    const l = (cuts[i + 1] - cuts[i]) * L, x = (cuts[i] + cuts[i + 1]) / 2 * L - L / 2;
    const e0 = i > 0 || o.j0 || (n === 1 && o.j0 === undefined), e1 = i < n - 1 || o.j1 || (n === 1 && o.j1 === undefined);
    const rows = along ? [[Wd * along, -Wd / 2 + Wd * along / 2], [Wd * (1 - along), Wd / 2 - Wd * (1 - along) / 2]] : [[Wd, 0]];
    for (const [wd, y] of rows) {
      const rl = round(l), rw = round(wd, 100), sd = 1 + Math.floor(rnd() * 3), jag = Math.min(0.12, wd * 0.8, l * 0.35);
      const key = `sp${rl}_${rw}_${Th.toFixed(3)}_${e0 ? 1 : 0}${e1 ? 1 : 0}_${sd}`;
      const M = mul(base, mat(x, y, 0));
      v.setFromMatrixPosition(M);
      frag(matKey, key, () => splinter(rl, rw, Th, e0 ? jag : 0, e1 ? jag : 0, sd * 7 + 1), M, color, [rl / 2, rw / 2, Th / 2],
        { vel: burst(v, vel, o), wood: true, spin: o.spin ?? 7, density: 480, fit: o.fit, extra: o.extra?.(rl, rw) });
    }
  }
}

/* ---------- flat glass ---------- */
const SH = [1, 2, 3].map(s => shatter(s * 77));
export const shardSet = i => SH[i];
export function glassShards(m, w, h, at, vel, power = 1, color, keep) {
  const s = Math.floor(rnd() * 3), W2 = Math.round(w * 20) / 20 || w, H2 = Math.round(h * 20) / 20 || h, gm = new THREE.Matrix4();
  const lite = W.dyn.size > W.maxFrags * 0.7;
  let i = 0;
  for (const sh of SH[s]) {
    i++;
    gm.copy(m).multiply(mat((sh.c[0] - 0.5) * w, (sh.c[1] - 0.5) * h, 0));
    const key = `sh${s}_${i}_${W2}_${H2}`, make = () => shardGeo(sh, W2, H2);
    const edge = Math.min(sh.c[0], sh.c[1], 1 - sh.c[0], 1 - sh.c[1]);
    if (keep && edge < 0.16 && sh.area < 0.06 && rnd() < 0.55) { keep.push({ key, make, m: gm.clone(), color }); continue; }
    if (lite && i % 3) continue;
    v.setFromMatrixPosition(gm);
    const r = Math.sqrt(sh.area * w * h) * 0.5;
    frag('lasi', key, make, gm, color, [r, r, 0.006], { vel: burst(v, vel, { from: at, push: 0.8 * power }), density: 1500, spin: 9, rest: 0.2, small: true });
  }
}
export { batch, col };
