// Fixed pieces of the house. A piece is one box and a few merged meshes until something hits it; then it opens
// into its own strips, and blows cut those one by one. Roles: load (logs, beams), skin (boards nailed to a load),
// stick (window and door joinery, held through its neighbours), unit (bricks), tile (roof tiles, plaster).
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { W, R, F, V, ONE, I4, rnd, mat, mul, part, show, hide, clearVox, restoreVox, burst, crowded } from './base.js';
import { frag, removeEnt, plankBits, thaw } from './debris.js';
import { spikes, bruise, notch, place, plainMat, box } from './strips.js';
import { fx } from './fx.js';

const v = V(), v2 = V(), v3 = V(), q = new THREE.Quaternion(), m5 = new THREE.Matrix4(), mi = new THREE.Matrix4();
const RAW = 0xe2bd86, FRESH = 0xd2a468;
export const hooks = { breakPane: null, wakeNear: null };

/* ---------- strips ---------- */
/** One board, log, brick or stick. frame: where the layer lies in the piece, x y z: place in the layer. */
export function strip(frame, x, y, z, l, w, t, o) {
  return {
    frame, x, y, z, l, w, t, m: mul(frame, mat(x, y, z)), hard: o.hard ?? 0.4, role: o.role || 'skin', skins: o.skins,
    hidden: o.hidden, anchor: o.anchor, soft: o.soft, solid: o.solid ?? true,
  };
}
/** Merged meshes for the whole piece: strips with the same material, colour and frame go together. */
function wholeParts(strips) {
  const groups = new Map(), frames = [];
  for (const s of strips) {
    if (s.hidden) continue;
    let f = frames.indexOf(s.frame);
    if (f < 0) f = frames.push(s.frame) - 1;
    for (const k of s.skins) {
      const id = `${k.mat}|${k.color}|${f}`;
      (groups.get(id) || groups.set(id, []).get(id)).push([s, k]);
    }
  }
  return [...groups.values()].map(list => {
    const key = 'K' + list.map(([s, k]) => `${k.key},${s.l.toFixed(3)},${s.x.toFixed(3)},${s.y.toFixed(3)},${s.z.toFixed(3)}`).join(';');
    const make = () => mergeGeometries(list.map(([s, k]) => place(k.make(s.l, s), s.x, s.y, s.z, k.log ? 1 : 2)));
    return part(list[0][1].mat, key, make, list[0][0].frame, list[0][1].color);
  });
}

/* ---------- pieces ---------- */
/** {m, half, off, kind, hp, vox, pal, sound} and either strips or the older parts + recipe. */
export function addChunk(o) {
  const p = V(), r = new THREE.Quaternion(), h = o.half, c = o.off || [0, 0, 0];
  o.m.decompose(p, r, v2);
  o.type = 'chunk'; o.pos = p; o.rot = r; o.hp0 = o.hp; o.str = 1; o.alive = true; o.open = null;
  if (o.strips) { o.parts = [...wholeParts(o.strips), ...(o.parts || [])]; o.recipe = (m, vel, f) => shatter(o, m, vel, f); }
  for (const t of o.parts) show(t, o.m);
  o.center = V(...c).applyQuaternion(r).add(p);
  o.mk = () => {
    const d = R.ColliderDesc.cuboid(...h).setTranslation(o.center.x, o.center.y, o.center.z).setRotation(r)
      .setCollisionGroups(o.floor ? F.floor : F.stat).setFriction(0.7);
    o.col = W.phys.createCollider(d); W.ents.set(o.col.handle, o);
  };
  o.mk();
  const e = m5.compose(o.center, r, ONE).elements, ax = i => Math.abs(e[i]) * h[0] + Math.abs(e[i + 4]) * h[1] + Math.abs(e[i + 8]) * h[2];
  o.ext = V(ax(0), ax(1), ax(2));
  W.chunks.push(o);
  return o;
}
export function linkChunks() {
  const C = W.chunks, cell = 1.6, grid = new Map();
  C.forEach((c, i) => {
    c.i = i; c.nb = [];
    const a = c.center, e = c.ext, f = (x, s) => Math.floor((x + s) / cell);
    for (let x = f(a.x, -e.x); x <= f(a.x, e.x); x++) for (let y = f(a.y, -e.y); y <= f(a.y, e.y); y++) for (let z = f(a.z, -e.z); z <= f(a.z, e.z); z++) {
      const k = x + ',' + y + ',' + z;
      (grid.get(k) || grid.set(k, []).get(k)).push(c);
    }
  });
  const s = 0.07, gap = (a, b, k) => Math.abs(a.center[k] - b.center[k]) - a.ext[k] - b.ext[k];
  for (const g of grid.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) {
    const a = g[i], b = g[j];
    if (a.nb.includes(b)) continue;
    const dx = gap(a, b, 'x'), dy = gap(a, b, 'y'), dz = gap(a, b, 'z');
    if (dx < s && dy < s && dz < s && (dx < -0.05) + (dy < -0.05) + (dz < -0.05) >= 2) { a.nb.push(b); b.nb.push(a); }
  }
}

/* ---------- what holds what ---------- */
const LIMIT = { wall: 2.1, win: 2.1, ceil: 4.75, roof: 5.7, post: 1.6, stone: 2.6, step: 2.4 };
/** Load path from the ground: free going up, costs its length sideways, dear when hanging. */
export function checkSupport() {
  const C = W.chunks, Qs = 0.24, bucket = [[]];
  for (const c of C) {
    c.cost = c.alive && c.center.y - c.ext.y < 0.55 ? 0 : Infinity; c.par = null;
    if (c.cost === 0) bucket[0].push(c);
  }
  for (let k = 0; k < bucket.length; k++) {
    const L = bucket[k];
    if (!L) continue;
    for (let i = 0; i < L.length; i++) {
      const a = L[i];
      if (Math.floor(a.cost / Qs) !== k) continue;
      for (const b of a.nb) {
        if (!b.alive) continue;
        const dy = b.center.y - a.center.y, dh = Math.hypot(b.center.x - a.center.x, b.center.z - a.center.z);
        const up = b.kind === 'roof' || b.kind === 'ceil' ? 0 : dy;
        const c = a.cost + (up > 0.25 ? 0.02 : dh) / Math.max(0.35, a.str) + (dy < -0.25 && b.kind !== 'roof' ? 3 : 0);
        if (c < b.cost - 1e-4) { b.cost = c; b.par = a; const n = Math.floor(c / Qs); (bucket[n] || (bucket[n] = [])).push(b); }
      }
    }
  }
  let n = 0;
  for (const c of C) if (c.alive && c.cost > (LIMIT[c.kind] || 3)) { dropChunk(c); n++; }
  // weight runs down the same paths; a piece that carries far more than it used to gives way
  const L = C.filter(c => c.alive).sort((a, b) => b.cost - a.cost || b.center.y - a.center.y);
  for (const c of L) c.load = 1;
  for (const c of L) if (c.par) c.par.load += c.load;
  if (!W.capped) { W.capped = true; for (const c of C) c.cap = Math.max(26, c.load * 2.4 + 10); return n; }
  const cap = c => c.cap * (0.25 + 0.75 * c.str);
  const over = L.filter(c => c.load > cap(c) && c.kind !== 'roof' && !c.floor).sort((a, b) => b.load / cap(b) - a.load / cap(a)).slice(0, 4);
  for (const c of over) {
    fx.creak(c.center);
    breakChunk(c, c.center, { x: (rnd() - 0.5) * 2, y: 0, z: (rnd() - 0.5) * 2 }, 0.7);
    W.broken--;
  }
  if (over.length) W.supportAt = W.time + 0.16;
  return n;
}

/* ---------- losing a piece ---------- */
function killChunk(c) {
  c.alive = false;
  if (!crowded(1)) for (const p of c.parts) if (p.cloth) frag(p.matKey, p.key, p.make, mul(c.m, p.local), p.color, p.cloth, { vel: { x: rnd() - 0.5, y: 0.5, z: rnd() - 0.5 }, density: 60, spin: 1 });
  dropCols(c); hideOpen(c); hideFringe(c);
  for (const p of c.parts) hide(p);
  clearVox(c);
  W.supportAt = W.supportAt || W.time + 0.12;
  if (c.panes) for (const p of c.panes) hooks.breakPane(p, p.center, v2.set(0, 0, 0), 1, true);
  c.onKill?.();
}
function dropCols(c) {
  if (c.col) { W.ents.delete(c.col.handle); W.phys.removeCollider(c.col, true); c.col = null; }
  if (c.open) for (const s of c.open) freeCol(s);
}
function freeCol(s) {
  if (!s.col) return;
  W.ents.delete(s.col.handle); W.phys.removeCollider(s.col, true); s.col = null;
}
function around(c) { // neighbours show broken ends, loose things nearby wake up
  for (const b of c.nb || []) if (b.alive) edges(b);
  hooks.wakeNear(c.center, 2);
  thaw(c.center, 1.5);
}
/** A whole piece tears off and falls. */
export function dropChunk(c) {
  const wasOpen = c.open, m = m5.compose(c.pos, c.rot, ONE).clone();
  if (wasOpen || c.floor || c.kind === 'stone') {
    const lite = crowded(0.6);
    if (!crowded(1)) shatter(c, m, { x: rnd() - 0.5, y: 0, z: rnd() - 0.5 }, { push: 0.3, lite, spin: 2 });
    killChunk(c); around(c);
    return;
  }
  const parts = c.parts;
  killChunk(c); around(c);
  if (crowded(1)) return;
  const d = R.RigidBodyDesc.dynamic().setTranslation(c.pos.x, c.pos.y, c.pos.z).setRotation(c.rot).setAngvel({ x: rnd() - 0.5, y: 0, z: rnd() - 0.5 });
  const b = W.phys.createRigidBody(d), k = W.phys.createCollider(R.ColliderDesc.cuboid(...c.half.map(x => x * 0.94)).setTranslation(...(c.off || [0, 0, 0]))
    .setDensity(320).setCollisionGroups(F.frag).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(3000), b);
  const own = parts.map(p => part(plainMat(p.matKey), p.key, p.make, p.local, p.color));
  const e = { type: 'fall', body: b, col: k, chunk: c, parts: own, alive: true, born: W.time };
  b.userData = e; W.ents.set(k.handle, e); W.dyn.add(e); W.frags.push(e);
  for (const p of own) show(p, m);
  if (rnd() < 0.25) fx.creak(c.center);
}
export function smashFall(e, at, vel) {
  if (!e.alive) return;
  const t = e.body.translation(), r = e.body.rotation(), M = new THREE.Matrix4().compose(V(t.x, t.y, t.z), new THREE.Quaternion(r.x, r.y, r.z, r.w), ONE);
  const c = e.chunk, l = e.body.linvel(), p = V(t.x, t.y, t.z);
  removeEnt(e);
  c.recipe(M, vel || { x: l.x * 0.5, y: Math.abs(l.y) * 0.12, z: l.z * 0.5 }, { from: at || p, push: 1.2, lite: crowded(0.6) });
  fx.dust(p, c.dust || 0xb7a898, 5, 0.7);
  if (rnd() < 0.5) fx.sound(c.sound || 'wood', p, 0.9);
}
/** The whole piece goes at once, as when the car drives through. */
export function breakChunk(c, at, vel, power = 1) {
  if (!c.alive) return;
  const m = m5.compose(c.pos, c.rot, ONE).clone();
  W.broken++;
  c.recipe(m, vel, { from: at, push: 1.3 * power, lite: crowded() });
  killChunk(c); around(c);
  fx.dust(c.center, c.dust || 0xb7a898, 5, 0.5); fx.chips(c.center, c.chip || 0x9a5a38, 7, vel); fx.sound(c.sound || 'wood', c.center, 1);
}

/** Pieces of strip s between a and b, thrown with vel. m: world matrix of the house piece. */
function stripBits(s, a, b, m, vel, o) {
  const l = b - a, base = mul(mul(m, s.m), mat((a + b) / 2, 0, 0));
  if (s.role === 'unit' || s.role === 'tile') {
    const k = s.skins[0];
    if (k.crumb) { v.setFromMatrixPosition(base); fx.dust(v, k.crumb, 2, 0.3); fx.chips(v, k.crumb, 5, vel); return; }
    const cut = !k.whole && l > 0.2 && rnd() < 0.4, half = [cut ? l / 4 : l / 2, s.w / 2, s.t / 2];
    for (const x of cut ? [-l / 4, l / 4] : [0]) {
      const M = mul(base, mat(x, 0, 0));
      v.setFromMatrixPosition(M);
      frag(plainMat(k.mat), k.key + (cut ? '_p' : '_e'), () => k.make(cut ? l / 2 : l, s), M, k.color, half,
        { vel: burst(v, vel, o), density: k.density || 1500, spin: o.spin ?? 6, sound: k.mat, rest: 0.08, fit: o.fit });
    }
    return;
  }
  const j = { j0: true, j1: true }, full = !o.lite;
  if (s.role === 'load') { // a log comes apart in billets, each keeping its own face
    const n = o.lite ? 1 : l > 0.5 ? 2 : 1, th = s.t / s.skins.length;
    s.skins.forEach((k, i) => {
      if (o.lite && i) return;
      const mk = k.raw && full ? 'hirsim' : plainMat(k.mat), c = k.raw && full ? RAWLOG : k.color;
      plankBits(mk, l, s.w - 0.01, o.lite ? s.t * 0.8 : th, mul(base, mat(0, 0, o.lite ? 0 : k.z ?? 0)), c, vel,
        { ...o, ...j, n, rip: full, spin: o.spin ?? 3, extra: k.raw && full ? faces(k, th) : null });
    });
    return;
  }
  const k = s.skins[0], raw = k.raw && full;
  if (s.soft) { // paper and card: flat scraps
    for (const y of [-1, 1]) {
      const M = mul(base, mat((rnd() - 0.5) * l * 0.4, y * s.w * 0.25, 0));
      v.setFromMatrixPosition(M);
      frag(plainMat(k.mat), `${k.key}_r${Math.round(l * 10)}`, () => k.make(Math.max(0.08, Math.round(l * 10) / 10), { ...s, w: s.w * 0.45 }), M, k.color, [l / 2, s.w * 0.22, 0.004],
        { vel: burst(v, vel, o), density: 90, spin: 6, small: true });
    }
    return;
  }
  plankBits(raw ? 'puu' : plainMat(k.mat), l, s.w, s.t, base, raw ? RAWWOOD : k.color, vel,
    { ...o, ...j, n: o.lite || l < 0.4 ? 1 : 1 + Math.round(rnd()), rip: full && rnd() < 0.4, extra: raw ? faces(k, s.t) : null });
}
const RAWLOG = new THREE.Color(0xd8b48c), RAWWOOD = new THREE.Color(0xc09a72);
/** The painted side of a piece of raw wood. k.raw tells which side it is on. */
const faces = (k, t) => (l, w) => [part(plainMat(k.mat), `kasvo${l}_${w}`, () => box(l * 0.93, w * 0.97, 0.004, { c: 0, grain: 0 }), mat(0, 0, k.raw * (t / 2 + 0.0005)), k.color)];
/** Everything still left of a piece turns into loose bits. */
function shatter(c, m, vel, o) {
  const segs = c.open || c.strips.map(s => ({ s, a: -s.l / 2, b: s.l / 2 }));
  const max = o.lite ? 4 : 18, step = Math.max(1, segs.length / max);
  for (let i = rnd() * step; i < segs.length; i += step) { const g = segs[Math.floor(i)]; stripBits(g.s, g.a, g.b, m, vel, o); }
}

/* ---------- opening a piece ---------- */
export function openChunk(c) {
  if (c.open || !c.strips) return;
  dropCols(c); hideFringe(c);
  for (const p of c.parts) hide(p);
  c.open = [];
  for (const s of c.strips) addSeg(c, s, -s.l / 2, s.l / 2, false, false);
  c.keep = c.parts.slice(wholeCount(c)); // drawn extras such as curtains stay
  for (const p of c.keep) show(p, c.m);
}
const fibrous = s => s.role !== 'unit' && s.role !== 'tile' && !s.soft;
const wholeCount = c => c.whole ?? (c.whole = c.parts.filter(p => p.key[0] === 'K').length);
function addSeg(c, s, a, b, ja, jb) {
  const g = { s, a, b, ja, jb, parts: [], wear: [], col: null };
  c.open.push(g);
  drawSeg(c, g);
  const M = mul(mul(c.m, s.m), mat((a + b) / 2, 0, 0));
  M.decompose(v, q, v2);
  g.col = W.phys.createCollider(R.ColliderDesc.cuboid((b - a) / 2, s.w / 2, Math.max(0.012, s.t / 2)).setTranslation(v.x, v.y, v.z).setRotation(q)
    .setCollisionGroups(c.floor ? F.floor : F.stat).setFriction(0.7));
  W.ents.set(g.col.handle, c);
  return g;
}
function drawSeg(c, g) {
  for (const p of g.parts) hide(p);
  const { s, a, b } = g, l = b - a, at = mul(s.m, mat((a + b) / 2, 0, 0));
  g.parts = s.skins.map(k => part(k.mat, `${k.key}/${l.toFixed(3)}`, () => k.make(l, s), at, k.color));
  if (fibrous(s)) for (const [on, x, rz] of [[g.jb || deadEnd(c, s, b), b, 0], [g.ja || deadEnd(c, s, a), a, Math.PI]]) if (on) g.parts.push(endSpikes(s, x, rz));
  for (const w of g.wear) if (w.mark) g.parts.push(w.mark);
  for (const p of g.parts) show(p, c.m);
}
function endSpikes(s, x, rz) {
  const sd = 1 + Math.floor(rnd() * 3), w = Math.round(s.w * 50) / 50, t = Math.max(0.012, Math.round(s.t * 0.9 * 100) / 100), len = s.role === 'load' ? 0.17 : Math.min(0.1, 0.03 + s.w * 0.3);
  return part('puu', `piikit${w}_${t}_${sd}_${len.toFixed(2)}`, () => spikes(w * 0.96, t, sd, len), mul(s.m, mat(x, 0, 0, 0, 0, rz)), RAW);
}
function dropSeg(g) { freeCol(g); for (const p of g.parts) hide(p); g.gone = true; }
function hideOpen(c) {
  if (!c.open) return;
  for (const g of c.open) dropSeg(g);
  if (c.keep) for (const p of c.keep) hide(p);
  c.open = null; c.keep = null;
}

/* ---------- broken ends at the border to a missing neighbour ---------- */
const inside = (n, p, e) => Math.abs(p.x - n.center.x) < n.ext.x + e && Math.abs(p.y - n.center.y) < n.ext.y + e && Math.abs(p.z - n.center.z) < n.ext.z + e;
function deadEnd(c, s, x) {
  if (Math.abs(Math.abs(x) - s.l / 2) > 0.005 || !c.nb) return false;
  v3.set(x * (1 + 0.04 / Math.max(0.1, Math.abs(x))), 0, 0).applyMatrix4(s.m).applyMatrix4(c.m);
  let dead = false;
  for (const n of c.nb) if (inside(n, v3, 0.01)) { if (n.alive) return false; dead = true; }
  return dead;
}
function edges(c) {
  if (!c.strips || c.noEdges) return;
  if (c.open) { for (const g of c.open) if (fibrous(g.s) && (Math.abs(g.a + g.s.l / 2) < 0.005 || Math.abs(g.b - g.s.l / 2) < 0.005)) drawSeg(c, g); return; }
  hideFringe(c);
  c.fringe = [];
  for (const s of c.strips) {
    if (!fibrous(s)) continue;
    if (deadEnd(c, s, s.l / 2)) c.fringe.push(endSpikes(s, s.l / 2, 0));
    if (deadEnd(c, s, -s.l / 2)) c.fringe.push(endSpikes(s, -s.l / 2, Math.PI));
  }
  for (const p of c.fringe) show(p, c.m);
}
function hideFringe(c) {
  if (c.fringe) for (const p of c.fringe) hide(p);
  c.fringe = null;
}

/* ---------- blows ---------- */
// r: reach of the blow, cut: half width it takes out of a board and of a log
const TOOLS = [{ r: 0.115, board: 0.15, log: 0.2, bite: 1 }, { r: 0.05, board: 0.035, log: 0.075, bite: 1.15 }];
const d0 = V();
/** A blow at a world point. Eats its way through the strips in the order it meets them. */
export function blow(c, at, dir, power, vel, tool = 0) {
  openChunk(c);
  const T0 = TOOLS[tool] || TOOLS[0];
  let energy = power * T0.bite, broke = 0;
  const near = [];
  for (const g of c.open) {
    mi.multiplyMatrices(c.m, g.s.m).invert();
    v.copy(at).applyMatrix4(mi); d0.copy(dir).transformDirection(mi);
    const du = Math.max(g.a - v.x, 0, v.x - g.b), dv = Math.max(Math.abs(v.y) - g.s.w / 2, 0);
    const along = Math.abs(d0.z) > 0.25 ? -v.z / d0.z : -v.z * Math.sign(d0.z || 1), u = v.x + d0.x * Math.min(0.4, Math.max(0, along)), dist = Math.hypot(du, dv);
    if (dist < T0.r && along > -0.16 && along < 0.7) near.push({ g, u: Math.max(g.a, Math.min(g.b, u)), dist, depth: along, side: Math.sign(d0.z) || 1 });
  }
  near.sort((a, b) => Math.round(a.depth / 0.04) - Math.round(b.depth / 0.04) || a.dist - b.dist);
  for (const h of near) {
    if (energy <= 0.02) break;
    const { g, u } = h, s = g.s;
    let w = g.wear.find(x => Math.abs(x.u - u) < (tool ? 0.13 : 0.22));
    if (!w) g.wear.push(w = { u, e: 0 });
    const need = s.hard - w.e;
    if (energy >= need) { energy -= Math.max(0.08, need * 0.85); 
      // with something solid still behind it a piece springs back towards the blow, otherwise it goes on through
      const solid = near.some(n => n !== h && n.depth > h.depth + 0.03 && n.g.s.role === 'load' && !n.g.gone);
      cut(c, g, w.u, T0, tool, solid ? { x: -vel.x * 0.55, y: 0.8, z: -vel.z * 0.55 } : vel, at, solid ? null : at); broke++;
    } else { w.e += energy; energy = 0; mark(c, g, w, tool, h.side); }
  }
  if (c.panes) for (const p of c.panes) if (p.alive && p.reach(at) < (broke ? 0.2 : 0.06)) hooks.breakPane(p, at, vel, power);
  if (broke) { settle(c, vel, at); W.dirty = true; W.supportAt = W.supportAt || W.time + 0.12; }
  return broke;
}
function mark(c, g, w, tool, side) {
  if (!fibrous(g.s)) return;
  const n = (w.n = (w.n || 0) + 1), sd = 1 + Math.floor(rnd() * 3), s = g.s, z = -side * (s.t / 2 + 0.001);
  const L = mul(s.m, mat(w.u, Math.max(-s.w * 0.3, Math.min(s.w * 0.3, (rnd() - 0.5) * 0.1)), z, 0, side > 0 ? Math.PI : 0));
  const k = 0.8 + n * 0.22, wide = Math.min(1, s.w / 0.16);
  L.scale(v.set(k, k * wide, 1));
  if (w.mark) { hide(w.mark); g.parts.splice(g.parts.indexOf(w.mark), 1); }
  w.mark = tool ? part('puu', 'lovi' + sd, () => notch(sd), L, FRESH) : part('puu', 'kolhu' + sd, () => bruise(sd), L, FRESH);
  g.parts.push(w.mark);
  show(w.mark, c.m);
}
function cut(c, g, u, T0, tool, vel, at, loose) {
  const s = g.s, i = c.open.indexOf(g), r = () => 0.75 + rnd() * 0.6, k = s.role === 'load' ? T0.log : T0.board;
  const snap = x => Math.round(x * 50) / 50;
  let a = snap(u - k * r()), b = snap(u + k * r());
  const min = s.role === 'load' ? 0.1 : 0.05;
  if (s.role === 'unit' || s.role === 'tile') { a = g.a; b = g.b; } else {
    if (a - g.a < min) a = g.a;
    if (g.b - b < min) b = g.b;
    if (tool && s.role === 'skin' && s.w > 0.07) { if (u - g.a < g.b - u) a = g.a; else b = g.b; } // the axe frees the shorter end of a board
    // leave a torn stub where the strip goes on into the next piece
    if (a === g.a && g.a <= -s.l / 2 + 0.005 && !deadEnd(c, s, g.a) && carriesOn(c, s, g.a)) a = Math.min(b, g.a + 0.02 * (1 + Math.floor(rnd() * 4)));
    if (b === g.b && g.b >= s.l / 2 - 0.005 && !deadEnd(c, s, g.b) && carriesOn(c, s, g.b)) b = Math.max(a, g.b - 0.02 * (1 + Math.floor(rnd() * 4)));
  }
  c.open.splice(i, 1);
  dropSeg(g);
  if (b - a > 0.02) stripBits(s, a, b, c.m, vel, { from: loose, push: 1.1, lite: crowded(0.8), fit: 0.7 });
  for (const [x0, x1, ja, jb] of [[g.a, a, g.ja, true], [b, g.b, true, g.jb]]) if (x1 - x0 > 0.015) {
    const n = addSeg(c, s, x0, x1, ja, jb);
    n.wear = g.wear.filter(w => w.u > x0 && w.u < x1 && w.e > 0);
    for (const w of n.wear) if (w.mark) { n.parts.push(w.mark); show(w.mark, c.m); }
  }
  W.broken += s.role === 'load' ? 1 : 0;
}
const carriesOn = (c, s, x) => { v3.set(x + Math.sign(x) * 0.04, 0, 0).applyMatrix4(s.m).applyMatrix4(c.m); return c.nb.some(n => n.alive && n.strips && inside(n, v3, 0.01)); };

/** After a cut: what has nothing behind or beside it comes off, and the piece loses strength and shade. */
function settle(c, vel, at) {
  const O = c.open, soft = { x: (vel?.x || 0) * 0.25, y: 0, z: (vel?.z || 0) * 0.25 }, off = new Set();
  const loads = O.filter(g => g.s.role === 'load'), had = c.strips.some(s => s.role === 'load');
  const held = (g, end) => Math.abs(end - Math.sign(end) * g.s.l / 2) < 0.006 && !deadEnd(c, g.s, end);
  for (const g of loads) if (!held(g, g.a) && !held(g, g.b)) off.add(g);
  const runsOn = g => [g.a, g.b].some(e => held(g, e) && carriesOn(c, g.s, e));
  if (had) for (const g of O) if (g.s.role === 'skin' && !loads.some(l => !off.has(l) && touches(g, l)) && !runsOn(g)) off.add(g);
  for (let again = true; again;) { // bricks need something under them, or a neighbour on both sides
    again = false;
    for (const g of O) if (g.s.role === 'unit' && !off.has(g) && !brickHeld(c, g, O, off)) { off.add(g); again = true; }
  }
  const bed = O.filter(g => g.s.role !== 'tile' && !off.has(g));
  for (const g of O) if (g.s.role === 'tile' && !bed.some(l => touches(g, l))) off.add(g);
  looseSticks(O, off);
  for (const g of off) { O.splice(O.indexOf(g), 1); dropSeg(g); stripBits(g.s, g.a, g.b, c.m, soft, { from: at, push: 0.4, spin: 2, lite: crowded(0.8), fit: 0.75 }); }
  // strength: the weakest course counts
  const rows = new Map();
  const bears = had ? 'load' : 'unit';
  for (const s of c.strips) if (s.role === bears) rows.set(row(s), [0, (rows.get(row(s))?.[1] || 0) + s.l]);
  for (const g of O) if (g.s.role === bears) rows.get(row(g.s))[0] += g.b - g.a;
  let str = 1, sum = 0;
  for (const [x, l] of rows.values()) { str = Math.min(str, x / l); sum += x / l; }
  c.str = rows.size ? Math.max(str, 0.4 * sum / rows.size) : O.length / c.strips.length;
  if (c.vox) clearVox(c, c.vox.filter(i => !c.voxGone?.has(i) && !covered(c, i, O)));
  if (!O.length || (rows.size ? sum / rows.size < 0.22 : O.length < c.strips.length * 0.35)) {
    shatter(c, c.m, soft, { from: at, push: 0.4, spin: 2, lite: crowded(0.7) });
    killChunk(c); around(c);
  } else hooks.wakeNear(at, 1.1);
}
/** Joinery hangs together through its joints: what no longer reaches an anchored stick comes off. */
function looseSticks(O, off) {
  const S = O.filter(g => g.s.role === 'stick' && !off.has(g));
  if (!S.length) return;
  const B = new Map(S.map(g => [g, bounds(g)])), seen = new Set(S.filter(g => g.s.anchor)), list = [...seen];
  for (let i = 0; i < list.length; i++) for (const g of S) if (!seen.has(g)) {
    const a = B.get(list[i]), b = B.get(g);
    if ([0, 1, 2].every(k => a[k] - 0.012 < b[k + 3] && b[k] - 0.012 < a[k + 3])) { seen.add(g); list.push(g); }
  }
  for (const g of S) if (!seen.has(g)) off.add(g);
}
function bounds(g) {
  const e = g.s.m.elements, h = [(g.b - g.a) / 2, g.s.w / 2, g.s.t / 2], c = (g.a + g.b) / 2, out = [];
  for (let k = 0; k < 3; k++) { const x = e[12 + k] + e[k] * c, d = Math.abs(e[k]) * h[0] + Math.abs(e[k + 4]) * h[1] + Math.abs(e[k + 8]) * h[2]; out[k] = x - d; out[k + 3] = x + d; }
  return out;
}
const row = s => Math.round((s.y + 50) * 20);
function touches(g, l) { // does this board cover part of that log?
  mi.copy(l.s.m).invert().multiply(g.s.m);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  v.set((g.a + g.b) / 2, 0, 0).applyMatrix4(mi);
  if (Math.abs(v.z) > (g.s.t + l.s.t) / 2 + 0.06 && Math.abs(mi.elements[10]) > 0.9) return false;
  for (const x of [g.a, g.b]) for (const y of [-g.s.w / 2, g.s.w / 2]) { v.set(x, y, 0).applyMatrix4(mi); x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y); }
  return x1 > l.a + 0.01 && x0 < l.b - 0.01 && y1 > -l.s.w / 2 + 0.01 && y0 < l.s.w / 2 - 0.01;
}
function brickHeld(c, g, O, off) {
  const s = g.s, bottom = Math.min(...c.strips.filter(t => t.role === 'unit').map(t => t.y));
  if (s.y < bottom + 0.02) return true;
  const side = [0, 0, 0, 0];
  for (const o of O) {
    if (o === g || off.has(o) || o.s.role !== 'unit') continue;
    const dy = o.s.y - s.y, dx = o.s.x - s.x, dz = o.s.z - s.z, nx = Math.abs(dx) < (s.l + o.s.l) * 0.47, nz = Math.abs(dz) < (s.t + o.s.t) * 0.47;
    if (dy < -0.02 && dy > -s.w * 1.5 && nx && nz) return true;
    if (Math.abs(dy) > 0.02) continue;
    if (nz && Math.abs(dx) < (s.l + o.s.l) * 0.6) side[dx < 0 ? 0 : 1] = 1;
    if (nx && Math.abs(dz) < (s.t + o.s.t) * 0.6) side[dz < 0 ? 2 : 3] = 1;
  }
  return !!((side[0] && side[1]) || (side[2] && side[3]));
}
function covered(c, i, O) { // is there still something solid around this voxel?
  const G = W.G, x = i % G.nx, y = Math.floor(i / G.nx) % G.ny, z = Math.floor(i / G.nx / G.ny);
  v.set(G.x + (x + 0.5) * G.v, G.y + (y + 0.5) * G.vy, G.z + (z + 0.5) * G.v);
  for (const g of O) {
    mi.multiplyMatrices(c.m, g.s.m).invert();
    v2.copy(v).applyMatrix4(mi);
    if (v2.x > g.a - 0.03 && v2.x < g.b + 0.03 && Math.abs(v2.y) < g.s.w / 2 + 0.05 && Math.abs(v2.z) < 0.3) return true;
  }
  return false;
}

/* ---------- putting it back ---------- */
export function resetChunks() {
  for (const c of W.chunks) {
    c.hp = c.hp0; c.str = 1;
    if (c.alive && !c.open && !c.fringe && !c.voxGone) continue;
    hideFringe(c);
    if (c.open) { dropCols(c); hideOpen(c); }
    c.alive = true;
    if (!c.col) c.mk();
    restoreVox(c, c.pal);
    for (const p of c.parts) show(p, c.m);
  }
}
export { I4, RAW };
