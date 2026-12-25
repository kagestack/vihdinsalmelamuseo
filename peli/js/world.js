// The breakable world: blows, collisions, stepping and rebuilding. The parts live in base, debris, chunks and proplib.
import * as THREE from 'three';
import {
  W, R, V, F, ONE, rnd, mat, part, show, hide, bodyMatrix, flushVox, resetVox, burst, crowded,
} from './base.js';
import { frag, removeEnt, trimFrags, clearDebris, splitWood, plankBits, glassShards, thaw } from './debris.js';
import { hooks, blow, breakChunk, checkSupport, smashFall, resetChunks } from './chunks.js';
import { breakProp, hurt, release, wakeNear, drawProp, resetProps, updateJoints } from './proplib.js';
import { fx } from './fx.js';

export { W, R, GR, grp, PAL, initWorld, mat, part, voxBox, addVox, bodyMatrix } from './base.js';
export { frag, removeEnt, trimFrags, splitWood, glassShards } from './debris.js';
export { addChunk, linkChunks, checkSupport, breakChunk } from './chunks.js';
export { defProp, prop, breakProp, release, spawnProp, drawProp } from './proplib.js';

/* ---------- window panes ---------- */
const q = new THREE.Quaternion(), v = V(), v2 = V(), m5 = new THREE.Matrix4();
const PANE = new THREE.Matrix4();
/** m: middle of the pane, z out of it. owner: the window it sits in. */
export function addPane(m, w, h, owner) {
  const t = V(), r = new THREE.Quaternion(), inv = m.clone().invert();
  const g = part('lasi', `pane${w.toFixed(3)}_${h.toFixed(3)}`, () => new THREE.PlaneGeometry(w, h), PANE);
  const p = { type: 'pane', m: m.clone(), w, h, parts: [g], center: V().setFromMatrixPosition(m), alive: true, kept: null };
  m.decompose(t, r, v2);
  p.reach = at => { v.copy(at).applyMatrix4(inv); return Math.hypot(Math.max(0, Math.abs(v.x) - w / 2), Math.max(0, Math.abs(v.y) - h / 2), v.z * 0.4); };
  p.mk = () => {
    p.col = W.phys.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, 0.012).setTranslation(t.x, t.y, t.z).setRotation(r)
      .setCollisionGroups(F.stat).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60));
    W.ents.set(p.col.handle, p);
  };
  p.mk(); show(g, m);
  W.panes.push(p); owner?.panes.push(p);
  return p;
}
/** all: the frame goes too, so nothing stays in it. */
export function breakPane(p, at, vel, power = 1, all = false) {
  if (all && p.kept) { for (const k of p.kept) hide(k); p.kept = null; }
  if (!p.alive) return;
  p.alive = false;
  hide(p.parts[0]);
  W.ents.delete(p.col.handle); W.phys.removeCollider(p.col, true); p.col = null;
  W.broken++;
  const keep = all ? null : [];
  glassShards(p.m, p.w, p.h, at, vel, power, undefined, keep);
  if (keep?.length) { p.kept = keep.map(k => part('lasi', k.key, k.make, k.m)); for (const k of p.kept) show(k, PANE); }
  fx.sound('glass', p.center, Math.min(1, 0.4 + p.w * p.h)); fx.glint(p.center, 14, vel);
}
hooks.breakPane = breakPane;
hooks.wakeNear = wakeNear;

/* ---------- blows ---------- */
/** power 1 is a good swing; tool 0 is the sledge, 1 the axe. */
export function hit(e, at, dir, power, tool = 0) {
  if (!e || !e.alive) return false;
  const vel = { x: dir.x * 3.4 * power, y: dir.y * 3 * power + 0.6, z: dir.z * 3.4 * power }, back = { x: -dir.x * 2, y: 1, z: -dir.z * 2 };
  if (e.type === 'pane') { breakPane(e, at, vel, power); return true; }
  if (e.type === 'chunk') {
    fx.dust(at, e.dust || 0xb7a898, 3, 0.22); fx.chips(at, e.chip || 0x9a5a38, tool ? 4 : 6, back);
    if (e.strips) { fx.sound(blow(e, at, dir, power, vel, tool) ? e.sound || 'wood' : e.sound === 'brick' ? 'tile' : tool ? 'chop' : 'thud', at, 0.85); return true; }
    e.hp -= power;
    if (e.hp <= 0) breakChunk(e, at, vel, power); else fx.sound(e.sound === 'tile' ? 'tile' : 'thud', at, 0.8);
    return true;
  }
  if (e.type === 'prop') return hitProp(e, at, dir, power, vel, tool);
  if (e.type === 'fall') { smashFall(e, at, vel); return true; }
  if (e.type !== 'frag' || !e.body) return false;
  push(e, at, dir, e.body.mass() * 4.5 * power, 0.3);
  if (e.wood && e.dims[0] > 0.2 && !crowded(1)) {
    const M = bodyMatrix(e, new THREE.Matrix4()), p = e.parts[0], d = e.dims;
    removeEnt(e);
    plankBits(e.matKey, d[0] * 2, d[1] * 2, d[2] * 2, M, p.color, vel, { from: at, n: 2, rip: tool > 0 });
    fx.chips(at, 0xa07a52, 6, vel); fx.sound('wood', at, 0.5);
  } else fx.sound('thud', at, 0.4);
  return true;
}
const push = (e, at, dir, k, up) => e.body.applyImpulseAtPoint({ x: dir.x * k, y: dir.y * k + k * up, z: dir.z * k }, at, true);
function hitProp(e, at, dir, power, vel, tool) {
  const s = e.o.sound, near = e.body.translation();
  if (!e.door) release(e);
  if (!e.fixed) push(e, at, dir, Math.min(e.mass, 30) * 2.6 * power, 0.25);
  wakeNear(near, 1.1);
  const off = hurt(e, at, vel, power * (tool ? 1.1 : 1));
  if (off) W.broken++;
  if (s === 'soft') fx.sound('soft', at, 0.7);
  else if (s !== 'metal') {
    fx.sound(off ? s || 'wood' : 'thud', at, 0.75);
    if (!s || s === 'wood') fx.chips(at, e.o.chip || 0xa07a52, 5, { x: -dir.x, y: 1.5, z: -dir.z });
  }
  if (off && e.o.spill) { fx.spill?.(at, e.o.spill); }
  return true;
}

/* ---------- stepping ---------- */
const queue = [], fallen = [];
export function stepWorld(dt) {
  W.time += dt; W.phys.timestep = dt;
  W.phys.step(W.events);
  W.events.drainContactForceEvents(ev => queue.push([ev.collider1(), ev.collider2(), ev.maxForceMagnitude() * dt]));
  let budget = 12;
  for (const [a, b, J] of queue) {
    const A = W.ents.get(a), B = W.ents.get(b);
    for (const [e, o, c] of [[A, B, a], [B, A, b]]) if (e?.alive && budget > 0) budget -= knock(e, o, J, c);
  }
  queue.length = 0;
  if (W.supportAt && W.time > W.supportAt) { W.supportAt = 0; checkSupport(); }
  updateJoints(dt);
  trimFrags();
}
/** A collision of strength J (impulse) on e by o. Returns how much breaking it caused. */
function knock(e, o, J, handle) {
  if (e.type === 'fall') { if (J > 60 && W.time - e.born > 0.15) { smashFall(e); return 1; } return 0; }
  if (e.type === 'pane') {
    if (J < 1.6 || !o?.body) return 0;
    const l = o.body.linvel(), p = o.body.translation();
    breakPane(e, V(p.x, p.y, p.z), { x: l.x * 0.5, y: l.y * 0.3, z: l.z * 0.5 }, 0.8);
    return 1;
  }
  if (e.type === 'chunk') {
    if (o?.type !== 'prop' || J < 55) return 0;
    const l = o.body.linvel(), s = Math.hypot(l.x, l.y, l.z) || 1, p = o.body.translation(), vel = { x: l.x * 0.5, y: 1, z: l.z * 0.5 };
    if (e.strips) { blow(e, V(p.x, p.y, p.z), V(l.x / s, l.y / s, l.z / s), Math.min(1.4, J / 110), vel, 0); return 1; }
    e.hp -= J / 110;
    if (e.hp <= 0) breakChunk(e, e.center, vel, 0.8);
    return 1;
  }
  if (e.type !== 'prop' || W.time - (e.born || 0) < 0.4) return 0;
  const lim = e.o.imp ?? e.o.hp ?? 20;
  if (J > lim) {
    const parts = e.live ? e.parts.length : e.T.src.length;
    if (parts > 4 && J < lim * 2.5 && e.cols.has(handle)) { // one part takes the knock
      if (W.time - (e.lastHurt || 0) < 0.1) return 0;
      e.lastHurt = W.time;
      const l = e.body.linvel();
      if (hurt(e, null, { x: l.x * 0.4, y: 0.4, z: l.z * 0.4 }, 0.45 * J / lim, e.cols.get(handle))) W.broken++;
      fx.sound(e.o.sound || 'wood', e.body?.translation() || e.home, Math.min(1, J / 60));
    } else breakProp(e, null, null, Math.min(1.5, J / 60));
    return 1;
  }
  if (J > 3 && W.time - (e.lastHit || 0) > 0.12) {
    e.lastHit = W.time;
    fx.sound(e.o.sound === 'metal' ? 'metal' : e.o.sound === 'soft' ? 'soft' : 'thud', e.body.translation(), Math.min(0.7, J / 40));
  }
  return 0;
}

export function syncWorld() {
  W.phys.forEachActiveRigidBody(b => {
    const e = b.userData;
    if (!e || !e.parts) return;
    const t = b.translation();
    if (t.y < -20) { fallen.push(e); return; }
    const r = b.rotation();
    m5.compose(v.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), ONE);
    if (e.type === 'prop') drawProp(e, m5); else for (const p of e.parts) show(p, m5);
  });
  for (const e of fallen) removeEnt(e);
  fallen.length = 0;
  flushVox();
}

W.sync = syncWorld; // for tests that step without drawing

/** Put the whole museum back together. */
export function resetWorld() {
  queue.length = 0;
  clearDebris();
  resetChunks();
  for (const p of W.panes) {
    if (p.kept) { for (const k of p.kept) hide(k); p.kept = null; }
    if (!p.alive) { p.alive = true; p.mk(); show(p.parts[0], p.m); }
  }
  resetProps();
  W.broken = 0; W.supportAt = 0;
  resetVox();
}
export { rnd, burst, thaw };
