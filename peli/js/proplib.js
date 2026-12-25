// Furniture and things: built from parts, drawn as a few merged meshes, broken part by part.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { batch } from './core.js';
import { box, cyl, rng } from './geo.js';
import { W, R, F, V, ONE, I4, rnd, mat, mul, T, part, show, hide, swapGeo, voxBox, clearVox, restoreVox, bodyMatrix, burst, crowded } from './base.js';
import { frag, plankBits, glassShards, dropBody } from './debris.js';
import { fx } from './fx.js';

const v = V(), v2 = V(), q = new THREE.Quaternion(), m5 = new THREE.Matrix4();
const defs = new Map(), types = new Map();
export function defProp(name, make, o = {}) { defs.set(name, { make, o }); }

/* ---------- builder ---------- */
class PB {
  constructor() { this.p = []; this.j = []; this.g = null; }
  /** Parts added inside f belong to a door or drawer that moves as one. */
  group(name, joint, f) { this.j.push({ name, ...joint }); this.g = name; f(); this.g = null; return this; }
  add(matKey, key, make, m, color, shape, half, br, o = {}) {
    this.p.push({ matKey, key, make, m, color, shape, half, br, g: this.g, hp: o.hp, loose: o.loose, torn: o.torn, extra: o.extra });
    return this;
  }
  box(matKey, color, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, o = {}) {
    return this.add(matKey, `b${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${o.c ?? ''}_${o.grain ?? ''}`, () => box(w, h, d, o),
      mat(x, y, z, rx, ry, rz), color, o.ghost ? null : 'box', [w / 2, h / 2, d / 2], o.br || (o.solid ? 'whole' : 'wood'), o);
  }
  solid(w, h, d, x, y, z) { return this.add(null, null, null, mat(x, y, z), undefined, 'box', [w / 2, h / 2, d / 2], 'gone'); }
  geo(matKey, color, key, make, half, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, o = {}) {
    return this.add(matKey, key, make, mat(x, y, z, rx, ry, rz), color, o.ghost ? null : o.shape || 'box', half, o.br || 'whole', o);
  }
  /** Round stick between two points. */
  rod(matKey, color, r, a, b, o = {}) {
    const d = v.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]), l = d.length(), r2 = o.r2 ?? r;
    const m = new THREE.Matrix4().makeRotationFromQuaternion(q.setFromUnitVectors(v2.set(0, 1, 0), d.normalize())).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(matKey, `r${r.toFixed(3)}_${r2.toFixed(3)}_${l.toFixed(3)}_${o.seg ?? 8}`, () => cyl(r, l, o.seg ?? 8, r2), m, color, o.ghost ? null : 'box', [r * 0.85, l / 2, r * 0.85], o.br || (matKey === 'rauta' || matKey === 'metalli' ? 'metal' : 'wood'), o);
  }
}

/* ---------- types: one set of meshes for all copies ---------- */
function typeOf(name, o) {
  const id = name + JSON.stringify(o, (k, x) => typeof x === 'function' ? undefined : x);
  let t = types.get(id);
  if (t) return t;
  const D = defs.get(name);
  if (!D) throw new Error('Esinettä ei ole: ' + name);
  const b = new PB();
  D.make(b, o);
  t = { id: types.size, name, src: b.p, joints: b.j, o: { ...D.o, ...o } };
  const G = new Map();
  t.src.forEach((p, i) => {
    p.i = i;
    if (!p.matKey) return;
    const k = `${p.matKey}|${p.color}|${p.g}`;
    (G.get(k) || G.set(k, []).get(k)).push(p);
  });
  t.skins = [...G.values()].map((list, i) => ({
    matKey: list[0].matKey, color: list[0].color, g: list[0].g,
    key: list.length === 1 ? list[0].key : `P${t.id}_${i}`, local: list.length === 1 ? list[0].m : I4,
    make: list.length === 1 ? list[0].make : () => mergeGeometries(list.map(p => p.make().applyMatrix4(p.m))),
  }));
  let vol = 0;
  for (const p of t.src) if (p.shape) { p.vol = p.half[0] * p.half[1] * p.half[2] * 8; vol += p.vol; }
  t.dens = t.o.mass ? t.o.mass / vol : t.o.density || 450; t.mass = t.o.mass || vol * t.dens;
  types.set(id, t);
  return t;
}
/** Which parts touch each other; worked out when the first copy breaks. */
function touching(t) {
  if (t.adj) return t.adj;
  const B = t.src.map(p => {
    const e = p.m.elements, h = p.half, c = [e[12], e[13], e[14]], x = i => Math.abs(e[i]) * h[0] + Math.abs(e[i + 4]) * h[1] + Math.abs(e[i + 8]) * h[2];
    return { c, h: [x(0), x(1), x(2)], tilt: Math.abs(e[0]) + Math.abs(e[5]) + Math.abs(e[10]) < 2.6, p };
  });
  const near = (a, b) => { // point samples of the thinner part against the box of the other when either is tilted
    if ([0, 1, 2].some(i => Math.abs(a.c[i] - b.c[i]) > a.h[i] + b.h[i] + 0.012)) return false;
    if (!a.tilt && !b.tilt) return true;
    for (const [s, o] of [[a, b], [b, a]]) {
      const inv = o.p.m.clone().invert().multiply(s.p.m), [x, y, z] = s.p.half, l = Math.max(x, y, z), ax = l === x ? 0 : l === y ? 1 : 2;
      for (let k = -8; k <= 8; k++) { const w = [0, 0, 0]; w[ax] = l * k / 8; v.set(...w).applyMatrix4(inv); const r = Math.min(...s.p.half) + 0.015; if (Math.abs(v.x) < o.p.half[0] + r && Math.abs(v.y) < o.p.half[1] + r && Math.abs(v.z) < o.p.half[2] + r) return true; }
    }
    return false;
  };
  t.adj = B.map(() => []);
  for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) if (!B[i].p.loose && !B[j].p.loose && near(B[i], B[j])) { t.adj[i].push(j); t.adj[j].push(i); }
  return t.adj;
}
/** How many full swings of the sledge a part takes. */
function toughness(p, t) {
  if (p.hp) return p.hp;
  if (p.br !== 'wood') return p.br === 'glass' || Array.isArray(p.br) ? 0.12 : p.br === 'metal' ? 1e9 : 0.8;
  const s = [...p.half].sort((a, b) => a - b), area = s[0] * s[1] * 4e4;
  return Math.min(2.6, 0.35 + area / 60) * (t.o.tough || 1);
}

/* ---------- a thing in the world ---------- */
export function prop(name, x, y, z, ry = 0, o = {}) {
  const t = typeOf(name, o), e = {
    type: 'prop', name, o: t.o, T: t, src: t.src, alive: false,
    home: { x, y, z, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, ry, o.rz || 0, 'YXZ')) },
  };
  e.whole = t.skins.map(k => Object.assign(part(k.matKey, k.key, k.make, k.local, k.color), { g: k.g }));
  if (t.joints.length) e.use = (at, look) => useJoint(e, at, look);
  W.props.push(e);
  spawnProp(e);
  return e;
}
function shapeOf(p, t) {
  const c = p.shape === 'cyl' ? R.ColliderDesc.cylinder(p.half[1], p.half[0]) : p.shape === 'ball' ? R.ColliderDesc.ball(p.half[0]) : R.ColliderDesc.cuboid(...p.half), o = t.o;
  return c.setDensity(t.dens).setFriction(o.fr ?? 0.65).setRestitution(0.08).setCollisionGroups(F.prop)
    .setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(Math.max(40, (o.hp ?? 20) * 12));
}
function makeBody(e, p, r, fixed, asleep) {
  const d = fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic();
  d.setTranslation(p.x, p.y, p.z).setRotation(r).setLinearDamping(0.1).setAngularDamping(0.4);
  if (!fixed && asleep) d.setSleeping(true);
  const b = W.phys.createRigidBody(d);
  e.body = b; b.userData = e; e.cols = new Map();
  for (const s of e.T.src) if (s.shape && (!e.live || e.live[s.i])) addCol(e, s);
  if (!fixed) W.dyn.add(e);
}
function addCol(e, s) {
  mul(jointMatrix(e, s.g), s.m).decompose(v, q, v2);
  const k = W.phys.createCollider(shapeOf(s, e.T).setTranslation(v.x, v.y, v.z).setRotation(q), e.body);
  W.ents.set(k.handle, e); e.cols.set(k.handle, s.i);
}
export function spawnProp(e) {
  const o = e.o, fixed = !!o.fixed;
  e.alive = true; e.born = W.time; e.hp = o.hp ?? 20; e.fixed = fixed; e.live = null; e.mass = e.T.mass; e.dents = 0;
  e.joints = e.T.joints.map(j => ({ j, a: 0, t: 0, sag: 0, sagT: 0 }));
  e.parts = e.whole;
  makeBody(e, e.home, e.home.q, fixed, true);
  drawProp(e);
  if (o.vox && !e.vox) {
    const b = o.vox, h = e.home;
    e.vox = voxBox(V(h.x + b[0], h.y + b[1], h.z + b[2]), V(h.x + b[3], h.y + b[4], h.z + b[5]), b[6]);
  }
}
/** Has it moved or been touched since the start? */
const pristine = e => {
  if (!e.alive || e.live || e.dents || e.fixed !== !!e.o.fixed || !e.body || e.joints.some(j => j.a || j.t || j.sag)) return false;
  const t = e.body.translation(), r = e.body.rotation(), h = e.home;
  return Math.hypot(t.x - h.x, t.y - h.y, t.z - h.z) < 0.004 && Math.abs(r.x * h.q.x + r.y * h.q.y + r.z * h.q.z + r.w * h.q.w) > 0.99999 && (e.fixed || e.body.isSleeping());
};
export function resetProps() {
  for (const e of W.props) if (e.temp) removeProp(e);
  W.props = W.props.filter(e => !e.temp);
  for (const e of W.props) {
    if (pristine(e)) { if (!e.fixed) drawProp(e, m5.compose(v.set(e.home.x, e.home.y, e.home.z), e.home.q, ONE)); continue; }
    removeProp(e);
    e.whole.forEach((p, i) => { const k = e.T.skins[i]; if (p.key !== k.key || e.dents) { p.key = k.key; p.geo = p.b.geo(k.key, k.make); } });
    restoreVox(e, e.o.vox?.[6]);
    spawnProp(e);
  }
}
function removeProp(e) {
  if (!e.alive) return;
  e.alive = false;
  for (const p of e.parts) hide(p);
  dropBody(e);
}

/* ---------- drawing, doors and drawers ---------- */
const jm = new THREE.Matrix4();
function jointMatrix(e, g) {
  const s = g && e.joints?.find(x => x.j.name === g);
  if (!s || (!s.a && !s.sag)) return I4;
  const j = s.j;
  if (j.kind === 'slide') return mat(0, 0, s.a);
  const M = mat(j.at[0], j.at[1], j.at[2], 0, s.a * j.dir);
  if (s.sag) M.multiply(mat(0, j.low || 0, 0)).multiply(mat(0, 0, 0, 0, 0, -s.sag * j.dir)).multiply(mat(0, -(j.low || 0), 0));
  return M.multiply(mat(-j.at[0], -j.at[1], -j.at[2]));
}
export function drawProp(e, M = bodyMatrix(e, m5)) {
  for (const p of e.parts) { if (p.g) { jm.multiplyMatrices(M, jointMatrix(e, p.g)); show(p, jm); } else show(p, M); }
}
const moving = new Set();
function useJoint(e, at, look) {
  if (!e.alive || !e.body) return '';
  v.copy(at).applyMatrix4(bodyMatrix(e, new THREE.Matrix4()).invert());
  let best = null, bd = 0.09;
  for (const p of e.T.src) {
    if (!p.g || (e.live && !e.live[p.i])) continue;
    const d = boxDistance(v, mul(jointMatrix(e, p.g), p.m), p.half);
    if (d < bd) { bd = d; best = p.g; }
  }
  const s = best && e.joints.find(x => x.j.name === best);
  if (!s) return '';
  if (look) return s.t ? 'E  sulje' : 'E  avaa';
  s.t = s.t ? 0 : s.j.max; moving.add(e);
  fx.sound('door', at, 0.7);
  return 'ok';
}
export function updateJoints(dt) {
  for (const e of moving) {
    let busy = false;
    if (e.alive && e.body) {
      for (const s of e.joints) {
        if (Math.abs(s.a - s.t) < 1e-3 && Math.abs(s.sag - s.sagT) < 1e-3) { s.a = s.t; continue; }
        s.a += (s.t - s.a) * Math.min(1, dt * 7); s.sag += (s.sagT - s.sag) * Math.min(1, dt * 9); busy = true;
        for (const [h, i] of e.cols) { const p = e.T.src[i]; if (p.g !== s.j.name) continue; mul(jointMatrix(e, p.g), p.m).decompose(v, q, v2); const c = W.phys.getCollider(h); c.setTranslationWrtParent(v); c.setRotationWrtParent(q); }
      }
      drawProp(e);
      if (busy && !e.fixed) wakeNear(e.body.translation(), 0.9);
    }
    if (!busy) moving.delete(e);
  }
}
const bi = new THREE.Matrix4(), bp = V();
function boxDistance(p, m, h) {
  bp.copy(p).applyMatrix4(bi.copy(m).invert());
  return Math.hypot(Math.max(0, Math.abs(bp.x) - h[0]), Math.max(0, Math.abs(bp.y) - h[1]), Math.max(0, Math.abs(bp.z) - h[2]));
}

/* ---------- damage ---------- */
/** From one merged mesh to separate parts. */
function unmerge(e) {
  if (e.live) return;
  e.live = e.T.src.map(() => 1); e.php = e.T.src.map(p => toughness(p, e.T));
  for (const p of e.whole) hide(p);
  e.parts = e.T.src.filter(p => p.matKey).map(p => Object.assign(part(p.matKey, p.key, p.make, p.m, p.color), { g: p.g, i: p.i }));
}
function nearest(e, at) {
  v.copy(at).applyMatrix4(bodyMatrix(e, new THREE.Matrix4()).invert());
  const p = v.clone();
  let best = null, bd = 1e9;
  for (const s of e.T.src) {
    if (!s.matKey || (e.live && !e.live[s.i])) continue;
    const d = boxDistance(p, mul(jointMatrix(e, s.g), s.m), s.half) + (s.shape ? 0 : 0.03);
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
/** One blow on a thing. Returns true when something came off. */
export function hurt(e, at, vel, power, idx) {
  const t = e.T, s = idx === undefined ? nearest(e, at) : t.src[idx];
  if (!s) return false;
  if (s.br === 'metal' || (s.br === 'whole' && e.o.sound === 'metal' && (s.matKey === 'metalli' || s.matKey === 'rauta'))) { dent(e, s, at, vel, power); return false; }
  if (s.br === 'cloth') fx.feathers?.(at, Math.round(6 + 10 * power), vel);
  unmerge(e);
  e.php[s.i] -= power;
  if (e.php[s.i] > 0) { // a hinge gives before the board does
    const j = s.g && e.joints.find(x => x.j.name === s.g);
    if (j && power > 0.45) {
      if (j.j.kind === 'hinge' && !j.sagT) { j.sagT = 0.14 + rnd() * 0.12; if (!j.t) j.t = j.j.max * (0.2 + rnd() * 0.5); moving.add(e); fx.sound('metal', at, 0.4); } else freeGroup(e, s.g, vel);
      return true;
    }
    return false;
  }
  losePart(e, s, at, vel, power);
  regroup(e, vel);
  return true;
}
function freeGroup(e, g, vel) { // a door off its last hinge, a drawer flying out
  const own = e.T.src.filter(p => p.g === g && e.live[p.i]).map(p => p.i);
  if (own.length) apart(e, own, vel, 1);
  regroup(e, vel);
}
function losePart(e, s, at, vel, power) {
  const M = bodyMatrix(e, new THREE.Matrix4()).multiply(jointMatrix(e, s.g)).multiply(s.m);
  takeOff(e, s.i);
  pieces(e, s, M, at, vel, power);
}
function takeOff(e, i) {
  e.live[i] = 0;
  const k = e.parts.findIndex(p => p.i === i);
  if (k >= 0) { hide(e.parts[k]); e.parts.splice(k, 1); }
  for (const [h, j] of e.cols) if (j === i) { W.ents.delete(h); const c = W.phys.getCollider(h); if (c) W.phys.removeCollider(c, true); e.cols.delete(h); }
}
/** What a single part turns into. L: its world matrix. */
function pieces(e, p, L, at, base, power, whole) {
  if (!p.matKey || p.br === 'gone') return;
  const o = { from: at, push: 1 + power * 0.6 }, lite = crowded(0.8), [a, b, d] = p.half;
  v.setFromMatrixPosition(L);
  const c = v.clone();
  if (p.br === 'glass') {
    const flat = Math.min(a, b, d) < 0.02;
    if (flat) glassShards(facing(L, p.half), 2 * (a < 0.02 ? d : a), 2 * (b < 0.02 ? d : b), at, base, power, undefined);
    else for (const r of lite ? [0] : [0, Math.PI / 2]) glassShards(mul(L, mat(0, 0, 0, 0, r)), a * 2, b * 2, at, base, power);
    fx.sound('glass', c, 0.6); fx.glint(c, 8, base);
  } else if (Array.isArray(p.br)) {
    const set = Array.isArray(p.br[0]) ? p.br[Math.floor(rnd() * p.br.length)] : p.br; // several ways to break, or one
    set.forEach((s, i) => {
      if (lite && i % 2) return;
      const K = mul(L, mat(...s.at));
      v2.setFromMatrixPosition(K);
      frag(p.matKey, s.key || `${p.key}_f${i}`, s.make, K, p.color, s.half, { vel: burst(v2, base, o), density: 1800, spin: 9, rest: 0.18, small: true });
    });
  } else if (p.br === 'cloth') {
    fx.feathers?.(c, 40, base);
    frag(p.matKey, p.key, p.make, L, p.color, p.half, { vel: burst(v, base, o), density: 120, spin: 3, scale: [1, 0.45, 1] });
  } else if (p.br === 'pages') {
    fx.pages?.(c, 7, base);
    frag(p.matKey, p.key, p.make, L, p.color, p.half, { vel: burst(v, base, o), density: 500, spin: 6 });
  } else if (p.br === 'crumb') {
    fx.chips(c, 0x8a5a34, 16, base);
    for (const x of [-1, 1]) frag(p.matKey, p.key + '_m', p.make, mul(L, mat(x * a * 0.5, 0, 0)), p.color, p.half.map(h => h * 0.5), { scale: [0.5, 0.8, 0.6], vel: burst(v, base, o), density: 400 });
  } else if (p.br === 'wood' && !whole && Math.max(a, b, d) > 0.05) {
    splitBox(p, L, base, { ...o, n: lite ? 1 : undefined, rip: !lite && rnd() < 0.5 });
  } else frag(p.matKey, p.key, p.make, L, p.color, p.half, { vel: burst(v, base, o), density: p.br === 'wood' ? 480 : 900, spin: 6, wood: p.br === 'wood' });
}
const facing = (L, h) => h[0] < 0.02 ? mul(L, mat(0, 0, 0, 0, Math.PI / 2)) : h[1] < 0.02 ? mul(L, mat(0, 0, 0, Math.PI / 2)) : L;
const AX = [V(1, 0, 0), V(0, 1, 0), V(0, 0, 1)];
function splitBox(p, L, vel, o) {
  const s = p.half.map((x, i) => [x * 2, i]).sort((a, b) => b[0] - a[0]), B = new THREE.Matrix4().makeBasis(AX[s[0][1]], AX[s[1][1]], AX[s[2][1]]);
  if (B.determinant() < 0) B.makeBasis(AX[s[0][1]], AX[s[1][1]], AX[s[2][1]].clone().negate());
  plankBits(p.matKey, s[0][0], s[1][0], s[2][0], mul(L, B), p.color, vel, o);
}
/** After parts have gone: whatever no longer hangs together goes its own way. */
function regroup(e, vel) {
  const adj = touching(e.T), seen = new Set(), comps = [];
  for (const p of e.T.src) {
    if (!e.live[p.i] || seen.has(p.i)) continue;
    const c = [p.i];
    seen.add(p.i);
    for (let k = 0; k < c.length; k++) for (const n of adj[c[k]]) if (e.live[n] && !seen.has(n)) { seen.add(n); c.push(n); }
    comps.push(c);
  }
  const size = c => c.reduce((a, i) => a + (e.T.src[i].vol || 1e-6), 0);
  comps.sort((a, b) => size(b) - size(a));
  if (!comps.length) { finish(e); return; }
  const stay = e.fixed && !e.o.hang ? comps.findIndex(c => c.some(i => e.T.src[i].shape)) : 0;
  comps.forEach((c, i) => { if (i !== Math.max(0, stay)) apart(e, c, vel, 0.6); });
  if (!e.cols.size) { for (const p of e.T.src) if (e.live[p.i]) losePart(e, p, bodyMatrix(e, m5) && V().setFromMatrixPosition(m5), vel, 0.5); finish(e); return; }
  if (e.fixed) { if (e.o.hang) release(e, true); } else e.body.wakeUp();
  e.mass = Math.max(0.05, size(comps[Math.max(0, stay)]) * e.T.dens);
}
function finish(e) {
  if (e.vox) { clearVox(e); }
  removeProp(e); e.onBreak?.();
}
/** Parts that leave together become a thing of their own; a single one is just a loose piece. */
function apart(e, list, vel, k) {
  const M = bodyMatrix(e, new THREE.Matrix4()), src = e.T.src, shaped = list.filter(i => src[i].shape);
  if (!shaped.length || (crowded(1) && shaped.length < 3)) { for (const i of list) { const J = mul(mul(M, jointMatrix(e, src[i].g)), src[i].m); takeOff(e, i); if (!crowded(1) && src[i].matKey) pieces(e, src[i], J, null, vel, 0.4, true); } return; }
  if (list.length === 1) { const p = src[list[0]], L = mul(mul(M, jointMatrix(e, p.g)), p.m); takeOff(e, p.i); pieces(e, p, L, null, { x: (vel?.x || 0) * k, y: 0.4, z: (vel?.z || 0) * k }, 0.3, true); return; }
  const g = src[list[0]].g, same = list.every(i => src[i].g === g), J = same ? jointMatrix(e, g).clone() : I4;
  const n = { type: 'prop', name: 'pala', o: { ...e.o, fixed: 0, hang: 0, vox: null }, T: e.T, src, temp: true, alive: true, born: W.time, hp: 10, fixed: false, dents: 0, joints: same ? [] : e.joints.map(j => ({ ...j })), home: e.home };
  n.live = src.map((p, i) => list.includes(i) ? 1 : 0); n.php = e.php.slice();
  const B = mul(M, J), p0 = V(), r0 = new THREE.Quaternion();
  B.decompose(p0, r0, v2);
  for (const i of list) takeOff(e, i);
  makeBody(n, p0, r0, false, false);
  n.parts = src.filter(p => p.matKey && n.live[p.i]).map(p => Object.assign(part(p.matKey, p.key, p.make, p.m, p.color), { g: p.g, i: p.i }));
  n.mass = n.body.mass();
  const l = e.fixed ? { x: 0, y: 0, z: 0 } : e.body.linvel();
  n.body.setLinvel({ x: l.x + (vel?.x || 0) * k, y: l.y + 0.3, z: l.z + (vel?.z || 0) * k }, true);
  n.body.setAngvel({ x: (rnd() - 0.5) * 3, y: (rnd() - 0.5) * 3, z: (rnd() - 0.5) * 3 }, true);
  W.props.push(n);
  drawProp(n);
}
/** Metal does not break, it bends: the mesh is swapped for one with a dent on the side that was hit. */
function dent(e, s, at, vel, power) {
  if (!at) { const t = e.body.translation(); at = V(t.x, t.y, t.z); }
  fx.sound('metal', at, Math.min(1, 0.4 + power * 0.5));
  if ((e.dents || 0) >= 3 || power < 0.35) return;
  const list = e.live ? e.parts.filter(p => p.i === s.i) : e.whole.filter(p => p.matKey === s.matKey && p.color?.getHex() === new THREE.Color(s.color ?? 0xffffff).getHex());
  if (!list.length) return;
  e.dents++;
  const inv = bodyMatrix(e, new THREE.Matrix4()).invert();
  for (const p of list) {
    const L = mul(p.local.clone().invert(), inv), a = V().copy(at).applyMatrix4(L), oct = Math.round(Math.atan2(a.z, a.x) / Math.PI * 4 + 8) % 8, high = a.y > 0 ? 1 : 0;
    const old = p.key, key = old + `~${oct}${high}`, make = p.make;
    p.make = () => bend(make(), oct / 4 * Math.PI, high); p.key = key;
    swapGeo(p, key, p.make);
  }
}
function bend(g, a, high) {
  g.computeBoundingBox();
  const b = g.boundingBox, h = b.max.y - b.min.y, r = Math.max(b.max.x, b.max.z, -b.min.x, -b.min.z), p = g.attributes.position;
  const c = V(Math.cos(a) * r, b.min.y + h * (high ? 0.72 : 0.36), Math.sin(a) * r), R0 = Math.max(0.03, Math.min(r * 1.1, h * 0.7 + 0.02));
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = v.distanceTo(c) / R0;
    if (d < 1) { const k = (1 - d * d) ** 2 * r * 0.42 * (0.85 + 0.15 * Math.sin(v.y * 90 + v.x * 70)); p.setXYZ(i, v.x - Math.cos(a) * k, v.y - k * 0.12, v.z - Math.sin(a) * k); }
  }
  g.computeVertexNormals();
  return g;
}

/** The whole thing flies apart (car, heavy fall). */
export function breakProp(e, at, vel, power = 1) {
  if (!e.alive) return;
  const l = e.body.linvel(), base = { x: l.x * 0.6 + (vel?.x || 0) * 0.5, y: l.y * 0.5 + (vel?.y || 0) * 0.4, z: l.z * 0.6 + (vel?.z || 0) * 0.5 };
  const M = bodyMatrix(e, new THREE.Matrix4()), c = V().setFromMatrixPosition(M);
  if (!e.temp) W.broken++;
  const all = e.T.src.filter(p => p.matKey && (!e.live || e.live[p.i])).sort((a, b) => (b.vol || 0) - (a.vol || 0));
  const max = crowded(0.8) ? 5 : crowded(0.5) ? 10 : 20, W0 = new Map();
  for (const p of all) W0.set(p, mul(mul(M, jointMatrix(e, p.g)), p.m));
  const metal = all.length <= 2 && all.every(p => p.br === 'metal');
  if (e.vox) clearVox(e);
  if (metal) { hurt(e, at || c, vel, 1); release(e, true); e.body.setLinvel({ x: base.x * 1.4, y: base.y + 1.5, z: base.z * 1.4 }, true); return; }
  removeProp(e); e.onBreak?.();
  all.slice(0, max).forEach(p => { const L = W0.get(p), near = !at || v.setFromMatrixPosition(L).distanceTo(at) < 0.5 + power * 0.35; pieces(e, p, L, at || c, base, power, !near); });
  const s = e.o.sound || 'wood';
  fx.sound(s, c, Math.min(1, 0.35 + e.mass / 40));
  if (s === 'wood') { fx.chips(c, e.o.chip || 0xa07a52, 10, base); fx.dust(c, 0xb9a88f, 3, 0.35); }
  if (e.o.spill) fx.spill?.(c, e.o.spill);
  wakeNear(c, 2.2);
}
/** Let a hanging or fixed thing go. */
export function release(e, force) {
  if (!e.fixed || !(e.o.hang || force) || !e.alive) return;
  e.fixed = false; e.born = W.time;
  e.body.setBodyType(R.RigidBodyType.Dynamic, true);
  W.dyn.add(e);
  if (e.door) e.body.setAngvel(v.set(rnd() < 0.5 ? 1.3 : -1.3, 0, 0).applyQuaternion(q.copy(e.body.rotation())), true);
}
/** Wake whatever stood on or next to a broken piece. */
export function wakeNear(p, r = 1.6) {
  for (const e of W.props) {
    if (!e.alive || !e.body) continue;
    const t = e.body.translation(), dx = t.x - p.x, dz = t.z - p.z;
    if (dx > r || dx < -r || dz > r || dz < -r) continue;
    const d = Math.hypot(dx, t.y - p.y, dz);
    if (e.fixed) { if ((e.o.hang && d < 0.75) || (e.door && d < 0.8)) release(e, true); } else if (d < r) e.body.wakeUp();
  }
}
export { T, rng, batch };
