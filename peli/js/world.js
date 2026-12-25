// Physics world and destruction: chunks (fixed house pieces), props (furniture), frags (debris)
import * as THREE from 'three';
import R from 'rapier';
import { batch, B, col, G, gi } from './core.js';
import { box, splinter, shatter, shardGeo, rng } from './geo.js';
import { fx } from './fx.js';
export const GR = { STATIC: 1, FRAG: 2, SMALL: 4, PLAYER: 8, CAR: 16, PROP: 32 };
export const grp = (m, f) => (m << 16) | f;
const F = { stat: grp(GR.STATIC, 0xffff), prop: grp(GR.PROP, 0xffff), frag: grp(GR.FRAG, GR.STATIC | GR.FRAG | GR.CAR | GR.PROP), small: grp(GR.SMALL, GR.STATIC | GR.CAR) };
export const W = { phys: null, scene: null, ents: new Map(), chunks: [], props: [], panes: [], frags: [], dyn: new Set(), broken: 0, events: null, maxFrags: 620, time: 0, dirty: false, vox: null, voxCount: null, onSupport: null };
const v = new THREE.Vector3(), v2 = new THREE.Vector3(), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), m5 = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1), rnd = Math.random;
export async function initWorld(scene) { await R.init(); W.phys = new R.World({ x: 0, y: -9.81, z: 0 }); W.phys.numSolverIterations = 4; W.scene = scene; W.events = new R.EventQueue(true); W.vox = new Uint8Array(G.nx * G.ny * G.nz); W.voxCount = new Uint8Array(W.vox.length); return R; }

/* ---------- palette for bounced light ---------- */
export const PAL = [[0, 0, 0], [0.40, 0.11, 0.07], [0.30, 0.17, 0.09], [0.40, 0.33, 0.25], [0.72, 0.70, 0.64], [0.10, 0.22, 0.32], [0.46, 0.27, 0.12], [0.50, 0.50, 0.40], [0.22, 0.15, 0.11], [0.30, 0.22, 0.18], [0.40, 0.38, 0.35]];
export function voxBox(min, max, p) { const out = [], a = Math.ceil((min.x - G.x) / G.v - 0.5 - 1e-3), b = Math.floor((max.x - G.x) / G.v - 0.5 + 1e-3), c = Math.ceil((min.y - G.y) / G.vy - 0.5 - 1e-3), d = Math.floor((max.y - G.y) / G.vy - 0.5 + 1e-3), e = Math.ceil((min.z - G.z) / G.v - 0.5 - 1e-3), f = Math.floor((max.z - G.z) / G.v - 0.5 + 1e-3); for (let k = Math.max(0, e); k <= Math.min(G.nz - 1, f); k++) for (let j = Math.max(0, c); j <= Math.min(G.ny - 1, d); j++) for (let i = Math.max(0, a); i <= Math.min(G.nx - 1, b); i++) out.push(i + G.nx * (j + G.ny * k)); return addVox(out, p); }
export function addVox(list, p) { for (const i of list) { W.vox[i] = p; W.voxCount[i]++; } return list; }
const cleared = [];
function clearVox(ent) { if (!ent.vox) return; for (const i of ent.vox) if (--W.voxCount[i] === 0) { W.vox[i] = 0; cleared.push(i); } ent.voxOff = true; }

/* ---------- drawing parts ---------- */
export function part(mat, key, make, local, color) { const b = batch(mat, W.scene); return { b, geo: b.geo(key, make), local, color: col(color), id: -1 }; }
function show(p, m) { m4.multiplyMatrices(m, p.local); if (p.id < 0) p.id = p.b.put(p.geo, m4, p.color); else p.b.setMatrixAt(p.id, m4); }
function hide(p) { if (p.id >= 0) { p.b.deleteInstance(p.id); p.id = -1; } }
export const mat = (x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);

/* ---------- fixed pieces of the house ---------- */
export function addChunk(o) { // {m, parts, half:[x,y,z], off, kind, hp, vox, recipe, sound}
  const p = new THREE.Vector3(), r = new THREE.Quaternion(); o.m.decompose(p, r, v2); o.type = 'chunk'; o.pos = p; o.rot = r; o.hp0 = o.hp; for (const t of o.parts) show(t, o.m);
  const h = o.half, c = o.off || [0, 0, 0]; v.set(...c).applyQuaternion(r).add(p); o.center = v.clone(); const mk = () => { const d = R.ColliderDesc.cuboid(...h).setTranslation(o.center.x, o.center.y, o.center.z).setRotation(r).setCollisionGroups(F.stat).setFriction(0.7); o.col = W.phys.createCollider(d); W.ents.set(o.col.handle, o); }; o.mk = mk; mk();
  m5.compose(o.center, r, one); const e = m5.elements; o.ext = new THREE.Vector3(Math.abs(e[0]) * h[0] + Math.abs(e[4]) * h[1] + Math.abs(e[8]) * h[2], Math.abs(e[1]) * h[0] + Math.abs(e[5]) * h[1] + Math.abs(e[9]) * h[2], Math.abs(e[2]) * h[0] + Math.abs(e[6]) * h[1] + Math.abs(e[10]) * h[2]); o.alive = true; W.chunks.push(o); return o; }
export function linkChunks() { const C = W.chunks, cell = 1.6, grid = new Map(); C.forEach((c, i) => { c.i = i; c.nb = []; const a = c.center, e = c.ext; for (let x = Math.floor((a.x - e.x) / cell); x <= Math.floor((a.x + e.x) / cell); x++) for (let y = Math.floor((a.y - e.y) / cell); y <= Math.floor((a.y + e.y) / cell); y++) for (let z = Math.floor((a.z - e.z) / cell); z <= Math.floor((a.z + e.z) / cell); z++) { const k = x + ',' + y + ',' + z; (grid.get(k) || grid.set(k, []).get(k)).push(c); } });
  for (const g of grid.values()) for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const a = g[i], b = g[j]; if (a.nb.includes(b)) continue; const s = 0.07, dx = Math.abs(a.center.x - b.center.x) - a.ext.x - b.ext.x, dy = Math.abs(a.center.y - b.center.y) - a.ext.y - b.ext.y, dz = Math.abs(a.center.z - b.center.z) - a.ext.z - b.ext.z; if (dx < s && dy < s && dz < s && (dx < -0.05) + (dy < -0.05) + (dz < -0.05) >= 2) { a.nb.push(b); b.nb.push(a); } } }
const LIMIT = { wall: 2.1, win: 2.1, ceil: 4.75, roof: 5.7, post: 1.6 };
export function checkSupport() { // load path: free going up, costs its length sideways, dear when hanging
  const C = W.chunks; for (const c of C) { c.cost = c.alive && c.center.y - c.ext.y < 0.55 ? 0 : Infinity; c.par = null; } const heap = C.filter(c => c.cost === 0); let bucket = [heap]; const Qs = 0.24;
  for (let k = 0; k < bucket.length; k++) { const L = bucket[k]; if (!L) continue; for (let i = 0; i < L.length; i++) { const a = L[i]; if (Math.floor(a.cost / Qs) !== k) continue; for (const b of a.nb) { if (!b.alive) continue; const dy = b.center.y - a.center.y, dh = Math.hypot(b.center.x - a.center.x, b.center.z - a.center.z), up = b.kind === 'roof' || b.kind === 'ceil' ? 0 : dy; const c = a.cost + (up > 0.25 ? 0.02 : dh) + (dy < -0.25 && b.kind !== 'roof' ? 3 : 0); if (c < b.cost - 1e-4) { b.cost = c; b.par = a; const n = Math.floor(c / Qs); (bucket[n] || (bucket[n] = [])).push(b); } } } }
  let n = 0; for (const c of C) if (c.alive && c.cost > (LIMIT[c.kind] || 3)) { dropChunk(c); n++; }
  // weight runs down the same paths; a piece that carries far more than it used to gives way
  const L = C.filter(c => c.alive).sort((a, b) => b.cost - a.cost || b.center.y - a.center.y); for (const c of L) c.load = 1; for (const c of L) if (c.par) c.par.load += c.load;
  if (!W.capped) { W.capped = true; for (const c of C) c.cap = Math.max(26, c.load * 2.4 + 10); return n; }
  const over = L.filter(c => c.load > c.cap && c.kind !== 'roof').sort((a, b) => b.load / b.cap - a.load / a.cap).slice(0, 4); for (const c of over) { fx.creak(c.center); breakChunk(c, c.center, { x: (rnd() - 0.5) * 2, y: 0, z: (rnd() - 0.5) * 2 }, 0.7); W.broken--; } if (over.length) W.supportAt = W.time + 0.16; return n; }
function killChunk(c) { c.alive = false; W.ents.delete(c.col.handle); W.phys.removeCollider(c.col, true); c.col = null; clearVox(c); W.dirty = true; W.supportAt = W.time + 0.12; if (c.panes) for (const p of c.panes) if (p.alive) breakPane(p, p.center, v2.set(0, 0, 0), 1); }
function dropChunk(c) { killChunk(c); wakeNear(c.center, 2); if (W.dyn.size > W.maxFrags) { for (const p of c.parts) hide(p); return; }
  const b = W.phys.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(c.pos.x, c.pos.y, c.pos.z).setRotation(c.rot).setAngvel({ x: rnd() - 0.5, y: 0, z: rnd() - 0.5 })); const h = c.half.map(x => x * 0.94), d = R.ColliderDesc.cuboid(...h).setTranslation(...(c.off || [0, 0, 0])).setDensity(320).setCollisionGroups(F.frag).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(3000); const k = W.phys.createCollider(d, b);
  const e = { type: 'fall', body: b, col: k, chunk: c, parts: c.parts, alive: true, born: W.time }; b.userData = e; W.ents.set(k.handle, e); W.dyn.add(e); W.frags.push(e); if (rnd() < 0.25) fx.creak(c.center); }

/* ---------- debris ---------- */
export function frag(matKey, key, make, m, color, half, o = {}) { // m: world matrix
  const b0 = batch(matKey, W.scene); const p = new THREE.Vector3(), r = new THREE.Quaternion(); m.decompose(p, r, v2); const vel = o.vel || { x: 0, y: 0, z: 0 }, w = o.spin ?? 5;
  const b = W.phys.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(p.x, p.y, p.z).setRotation(r).setLinvel(vel.x, vel.y, vel.z).setAngvel({ x: (rnd() - 0.5) * w, y: (rnd() - 0.5) * w, z: (rnd() - 0.5) * w }).setLinearDamping(0.08).setAngularDamping(0.5)); const hs = half.map(x => Math.max(x * 0.92, 0.006)), small = Math.max(...half) < 0.13;
  const d = R.ColliderDesc.cuboid(...hs).setDensity(o.density || 480).setFriction(0.75).setRestitution(o.rest ?? 0.12).setCollisionGroups(small ? F.small : F.frag); const k = W.phys.createCollider(d, b);
  const e = { type: 'frag', body: b, col: k, parts: [{ b: b0, geo: b0.geo(key, make), local: o.scale ? new THREE.Matrix4().makeScale(...o.scale) : m4.identity().clone(), color: color?.isColor ? color : col(color), id: -1 }], alive: true, born: W.time, small, wood: o.wood, dims: half, matKey, sound: o.sound }; b.userData = e; W.ents.set(k.handle, e); W.dyn.add(e); W.frags.push(e); m5.compose(p, r, one); show(e.parts[0], m5); return e; }
export function removeEnt(e) { if (!e.alive) return; e.alive = false; for (const p of e.parts) hide(p); W.ents.delete(e.col?.handle); if (e.body) { for (let i = 0; i < e.body.numColliders(); i++) W.ents.delete(e.body.collider(i).handle); W.phys.removeRigidBody(e.body); e.body = null; } W.dyn.delete(e); }
export function trimFrags() { if (W.frags.length > W.maxFrags) { let n = W.frags.length - W.maxFrags; W.frags = W.frags.filter(e => { if (!e.alive) return false; if (n > 0 && W.time - e.born > 2 && (e.small || e.body.isSleeping() || n > 150)) { n--; removeEnt(e); return false; } return true; }); } else if (W.time % 5 < 0.02) W.frags = W.frags.filter(e => e.alive); }
const X = new THREE.Vector3(), Y = new THREE.Vector3(), Z = new THREE.Vector3();
/** Break a wooden box (local matrix L in frame m) along its longest side. */
export function splitWood(matKey, w, h, d, m, color, vel, o = {}) {
  const s = [[w, 0], [h, 1], [d, 2]].sort((a, b) => b[0] - a[0]), [L, a0] = s[0], [Wd, a1] = s[1], [Th, a2] = s[2]; const n = o.n || (L > 1.5 ? 3 : L > 0.32 ? 2 : 1); const E = [X.set(1, 0, 0), Y.set(0, 1, 0), Z.set(0, 0, 1)], bx = new THREE.Matrix4().makeBasis(E[a0].clone(), E[a1].clone(), E[a2].clone()); if (bx.determinant() < 0) bx.makeBasis(E[a0].clone(), E[a1].clone(), E[a2].clone().negate());
  const base = new THREE.Matrix4().multiplyMatrices(m, bx); const cuts = [0]; for (let i = 1; i < n; i++) cuts.push((i + (rnd() - 0.5) * 0.45) / n); cuts.push(1);
  for (let i = 0; i < n; i++) { const l = (cuts[i + 1] - cuts[i]) * L, jag = Math.min(0.09, Wd * 0.7, l * 0.3), sd = 1 + Math.floor(rnd() * 3), r2 = x => Math.max(0.01, Math.round(x * 25) / 25), rl = r2(l), k = `sp${rl}_${Wd.toFixed(3)}_${Th.toFixed(3)}_${i > 0 || n === 1 ? 1 : 0}_${i < n - 1 ? 1 : 0}_${sd}`;
    const M2 = base.clone().multiply(new THREE.Matrix4().makeTranslation((cuts[i] + cuts[i + 1]) / 2 * L - L / 2, 0, 0)); v.setFromMatrixPosition(M2); const kick = burst(v, vel, o); frag(matKey, k, () => splinter(rl, Wd, Th, i > 0 || n === 1 ? jag : 0, i < n - 1 ? jag : 0, sd * 7 + 1), M2, color, [rl / 2, Wd / 2, Th / 2], { vel: kick, wood: true, spin: o.spin ?? 7, density: 480 }); } }
function burst(p, vel, o) { const f = o.from, s = o.push ?? 1.4; const k = { x: (vel?.x || 0) * (0.45 + rnd() * 0.75) + (rnd() - 0.5) * 1.2, y: (vel?.y || 0) * 0.7 + rnd() * 1.3, z: (vel?.z || 0) * (0.45 + rnd() * 0.75) + (rnd() - 0.5) * 1.2 }; if (f) { const dx = p.x - f.x, dy = p.y - f.y, dz = p.z - f.z, l = Math.hypot(dx, dy, dz) + 0.25; k.x += dx / l * s; k.y += dy / l * s; k.z += dz / l * s; } return k; }
export function breakChunk(c, at, vel, power = 1) { if (!c.alive) return; const m = m5.compose(c.pos, c.rot, one).clone(); for (const p of c.parts) hide(p); killChunk(c); W.broken++; c.recipe(m, vel, { from: at, push: 1.3 * power, lite: W.dyn.size > W.maxFrags * 0.75 }); fx.dust(c.center, c.dust || 0xb7a898, 5, 0.5); fx.chips(c.center, c.chip || 0x9a5a38, 7, vel); fx.sound(c.sound || 'wood', c.center, 1); wakeNear(c.center, 2); W.onBreak?.(c); }
const SH = [1, 2, 3].map(s => shatter(s * 77)); const gm = new THREE.Matrix4();
export function addPane(m, w, h, owner) { const p = { type: 'pane', m: m.clone(), w, h, parts: [part('lasi', `pane${w.toFixed(3)}_${h.toFixed(3)}`, () => { const g = new THREE.PlaneGeometry(w, h); return g; }, new THREE.Matrix4(), undefined)], center: new THREE.Vector3().setFromMatrixPosition(m), alive: true }; const t = new THREE.Vector3(), r = new THREE.Quaternion(); m.decompose(t, r, v2); p.mk = () => { p.col = W.phys.createCollider(R.ColliderDesc.cuboid(w / 2, h / 2, 0.012).setTranslation(t.x, t.y, t.z).setRotation(r).setCollisionGroups(F.stat).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60)); W.ents.set(p.col.handle, p); }; p.mk(); show(p.parts[0], m); W.panes.push(p); owner?.panes.push(p); return p; }
export function breakPane(p, at, vel, power = 1) { if (!p.alive) return; p.alive = false; hide(p.parts[0]); W.ents.delete(p.col.handle); W.phys.removeCollider(p.col, true); p.col = null; W.broken++; glassShards(p.m, p.w, p.h, at, vel, power); fx.sound('glass', p.center, Math.min(1, 0.4 + p.w * p.h)); fx.glint(p.center, 14, vel); }
export function glassShards(m, w, h, at, vel, power = 1, color) { const s = Math.floor(rnd() * 3); let i = 0; const lite = W.dyn.size > W.maxFrags * 0.7; for (const sh of SH[s]) { i++; if (lite && i % 3) continue; const W2 = Math.round(w * 20) / 20, H2 = Math.round(h * 20) / 20; gm.copy(m).multiply(m4.makeTranslation((sh.c[0] - 0.5) * w, (sh.c[1] - 0.5) * h, 0)); v.setFromMatrixPosition(gm); const r = Math.sqrt(sh.area * w * h) * 0.5; frag('lasi', `sh${s}_${i}_${W2}_${H2}`, () => shardGeo(sh, W2 || w, H2 || h), gm, color, [r, r, 0.006], { vel: burst(v, vel, { from: at, push: 0.8 * power }), density: 1500, spin: 9, rest: 0.2 }).small = true; } }

/* ---------- furniture ---------- */
const defs = new Map();
export function defProp(name, make, o = {}) { defs.set(name, { make, o }); }
class PB { // prop builder
  constructor() { this.p = []; }
  add(matKey, key, make, m, color, shape, half, br) { this.p.push({ matKey, key, make, m, color, shape, half, br }); return this; }
  box(matKey, color, w, h, d, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, o = {}) { return this.add(matKey, `b${w.toFixed(3)}_${h.toFixed(3)}_${d.toFixed(3)}_${o.c ?? ''}_${o.grain ?? ''}`, () => box(w, h, d, o), mat(x, y, z, rx, ry, rz), color, o.ghost ? null : 'box', [w / 2, h / 2, d / 2], o.br || (o.solid ? 'whole' : 'wood')); }
  solid(w, h, d, x, y, z) { return this.add(null, null, null, mat(x, y, z), undefined, 'box', [w / 2, h / 2, d / 2], 'gone'); }
  geo(matKey, color, key, make, half, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, o = {}) { return this.add(matKey, key, make, mat(x, y, z, rx, ry, rz), color, o.ghost ? null : o.shape || 'box', half, o.br || 'whole'); }
}
export function prop(name, x, y, z, ry = 0, o = {}) {
  const D = defs.get(name), b = new PB(); D.make(b, o); const e = { type: 'prop', name, o: { ...D.o, ...o }, home: { x, y, z, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(o.rx || 0, ry, o.rz || 0, 'YXZ')) }, src: b.p, alive: false };
  e.parts = b.p.filter(p => p.matKey).map(p => { const t = part(p.matKey, p.key, p.make, p.m, p.color); t.src = p; return t; }); W.props.push(e); spawnProp(e); return e; }
export function spawnProp(e) { const h = e.home, o = e.o, fixed = !!o.fixed; const d = fixed ? R.RigidBodyDesc.fixed() : R.RigidBodyDesc.dynamic(); d.setTranslation(h.x, h.y, h.z).setRotation(h.q).setLinearDamping(0.1).setAngularDamping(0.4); if (!fixed) d.setSleeping(true); const b = W.phys.createRigidBody(d); e.body = b; b.userData = e; e.alive = true; e.born = W.time; e.hp = o.hp ?? 20; e.fixed = fixed;
  let vol = 0; const sh = e.src.filter(p => p.shape); for (const p of sh) vol += p.half[0] * p.half[1] * p.half[2] * 8; const dens = o.mass ? o.mass / vol : o.density || 450; const t = new THREE.Vector3(), r = new THREE.Quaternion();
  for (const p of sh) { p.m.decompose(t, r, v2); const c = p.shape === 'cyl' ? R.ColliderDesc.cylinder(p.half[1], p.half[0]) : p.shape === 'ball' ? R.ColliderDesc.ball(p.half[0]) : R.ColliderDesc.cuboid(...p.half); c.setTranslation(t.x, t.y, t.z).setRotation(r).setDensity(dens).setFriction(o.fr ?? 0.65).setRestitution(0.08).setCollisionGroups(F.prop).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(Math.max(40, (o.hp ?? 20) * 12)); const k = W.phys.createCollider(c, b); W.ents.set(k.handle, e); }
  e.mass = o.mass || vol * dens; m5.compose(v.set(h.x, h.y, h.z), h.q, one); for (const p of e.parts) show(p, m5); if (!fixed) W.dyn.add(e); if (o.vox && !e.vox) e.vox = voxBox(new THREE.Vector3(h.x + o.vox[0], h.y + o.vox[1], h.z + o.vox[2]), new THREE.Vector3(h.x + o.vox[3], h.y + o.vox[4], h.z + o.vox[5]), o.vox[6]); }
export function bodyMatrix(e, out = m5) { const t = e.body.translation(), r = e.body.rotation(); return out.compose(v.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), one); }
export function breakProp(e, at, vel, power = 1) { if (!e.alive) return; const M = bodyMatrix(e, new THREE.Matrix4()), lv = e.body.linvel(), base = { x: lv.x * 0.6 + (vel?.x || 0) * 0.5, y: lv.y * 0.5 + (vel?.y || 0) * 0.4, z: lv.z * 0.6 + (vel?.z || 0) * 0.5 }; const c = v.setFromMatrixPosition(M).clone(); W.broken++; if (e.vox) { clearVox(e); W.dirty = true; } removeEnt(e); e.onBreak?.(); const lite = W.dyn.size > W.maxFrags * 0.8, L = new THREE.Matrix4();
  for (const p of e.src) { L.multiplyMatrices(M, p.m); v.setFromMatrixPosition(L); const near = at ? v.distanceTo(at) < 0.5 + power * 0.35 : true, o = { from: at || c, push: 1.0 + power * 0.6 }; const [a, b, d] = p.half;
    if (p.br === 'glass') { for (const rot of lite ? [0] : [0, Math.PI / 2]) glassShards(L.clone().multiply(m4.makeRotationY(rot)), a * 2, b * 2, at || c, base, power, col(p.color)); fx.sound('glass', c, 0.6); fx.glint(c, 8, base); }
    else if (p.br === 'gone') continue;
    else if (Array.isArray(p.br)) p.br.forEach((s, i) => { if (lite && i % 2) return; const K = L.clone().multiply(m4.makeTranslation(...s.at)); v2.setFromMatrixPosition(K); frag(p.matKey, p.key + '_f' + i, s.make, K, col(p.color), s.half, { vel: burst(v2, base, o), density: 1800, spin: 9, rest: 0.18 }); });
    else if (p.br === 'wood' && near && Math.max(a, b, d) > 0.09) splitWood(p.matKey, a * 2, b * 2, d * 2, L, col(p.color), base, { ...o, n: lite ? 1 : undefined });
    else frag(p.matKey, p.key, p.make, L, col(p.color), p.half, { vel: burst(v, base, o), density: p.br === 'whole' ? 900 : 480, spin: 6, wood: p.br === 'wood' }); }
  const s = e.o.sound || 'wood'; fx.sound(s, c, Math.min(1, 0.35 + e.mass / 40)); if (s === 'wood') { fx.chips(c, e.o.chip || 0xa07a52, 10, base); fx.dust(c, 0xb9a88f, 3, 0.35); } wakeNear(c, 2.2); W.onBreak?.(e); }

/** Let a hanging or fixed thing go, and wake whatever stood on or next to a broken piece. */
export function release(e, force) { if (e.fixed && (e.o.hang || force) && e.alive) { e.fixed = false; e.body.setBodyType(R.RigidBodyType.Dynamic, true); W.dyn.add(e); e.born = W.time; if (e.door) { const q = new THREE.Quaternion().copy(e.body.rotation()), a = new THREE.Vector3(rnd() < 0.5 ? 1.3 : -1.3, 0, 0).applyQuaternion(q); e.body.setAngvel(a, true); } } }
function wakeNear(p, r = 1.6) { for (const e of W.props) { if (!e.alive) continue; const t = e.body.translation(), d = Math.hypot(t.x - p.x, t.y - p.y, t.z - p.z); if (e.fixed ? (e.o.hang && d < 1.4) || (e.door && d < 1.05) : d < r) e.fixed ? release(e, true) : e.body.wakeUp(); } }

/* ---------- hits ---------- */
export function hit(e, at, dir, power, src) { // power: 1 = a good swing
  if (!e || !e.alive) return false; const vel = { x: dir.x * 3.4 * power, y: dir.y * 3 * power + 0.6, z: dir.z * 3.4 * power };
  if (e.type === 'pane') { breakPane(e, at, vel, power); return true; }
  if (e.type === 'chunk') { e.hp -= power; fx.dust(at, e.dust || 0xb7a898, 3, 0.22); fx.chips(at, e.chip || 0x9a5a38, 6, { x: -dir.x * 2, y: 1, z: -dir.z * 2 }); if (e.hp <= 0) breakChunk(e, at, vel, power); else fx.sound(e.sound === 'tile' ? 'tile' : 'thud', at, 0.8); return true; }
  if (e.type === 'prop') { release(e); e.hp -= power * 22; if (!e.fixed) { const k = Math.min(e.mass, 30) * 2.6 * power; e.body.applyImpulseAtPoint({ x: dir.x * k, y: dir.y * k + k * 0.25, z: dir.z * k }, at, true); } if (e.hp <= 0) breakProp(e, at, vel, power); else { fx.sound(e.o.sound === 'metal' ? 'metal' : e.o.sound === 'soft' ? 'soft' : 'thud', at, 0.7); if (e.o.sound !== 'metal' && e.o.sound !== 'soft') fx.chips(at, e.o.chip || 0xa07a52, 5, { x: -dir.x, y: 1.5, z: -dir.z }); } return true; }
  if (e.type === 'fall') { smashFall(e, at, vel); return true; }
  if (e.type === 'frag') { const k = e.body.mass() * 4.5 * power; e.body.applyImpulseAtPoint({ x: dir.x * k, y: dir.y * k + k * 0.3, z: dir.z * k }, at, true); if (e.wood && e.dims[0] > 0.2 && W.dyn.size < W.maxFrags) { const M = bodyMatrix(e, new THREE.Matrix4()), p = e.parts[0]; removeEnt(e); splitWood(e.matKey, e.dims[0] * 2, e.dims[1] * 2, e.dims[2] * 2, M, p.color, vel, { from: at, n: 2 }); fx.chips(at, 0xa07a52, 6, vel); fx.sound('wood', at, 0.5); } else fx.sound('thud', at, 0.4); return true; } }
function smashFall(e, at, vel) { if (!e.alive) return; const M = bodyMatrix(e, new THREE.Matrix4()), c = e.chunk, l = e.body.linvel(); removeEnt(e); v.setFromMatrixPosition(M); const p = v.clone(); c.recipe(M, vel || { x: l.x * 0.5, y: Math.abs(l.y) * 0.12, z: l.z * 0.5 }, { from: at || p, push: 1.2, lite: W.dyn.size > W.maxFrags * 0.6 }); fx.dust(p, c.dust || 0xb7a898, 5, 0.7); if (rnd() < 0.5) fx.sound(c.sound || 'wood', p, 0.9); }

/* ---------- stepping ---------- */
const queue = [];
export function stepWorld(dt) { W.time += dt; W.phys.timestep = dt; W.phys.step(W.events);
  W.events.drainContactForceEvents(ev => queue.push([ev.collider1(), ev.collider2(), ev.maxForceMagnitude() * dt]));
  let budget = 14; for (const [a, b, J] of queue) { const A = W.ents.get(a), Bb = W.ents.get(b); for (const [e, o] of [[A, Bb], [Bb, A]]) { if (!e || !e.alive) continue;
      if (e.type === 'fall') { if (J > 60 && budget-- > 0 && W.time - e.born > 0.15) smashFall(e); }
      else if (e.type === 'pane') { if (J > 1.6 && o && o.body) { const l = o.body.linvel(); breakPane(e, null, { x: l.x * 0.5, y: l.y * 0.3, z: l.z * 0.5 }, 0.8); } }
      else if (e.type === 'prop' && W.time - (e.born || 0) > 0.4) { if (J > (e.o.imp ?? e.o.hp ?? 20)) { if (budget-- > 0) breakProp(e, null, null, Math.min(1.5, J / 60)); } else if (J > 3 && W.time - (e.lastHit || 0) > 0.12) { e.lastHit = W.time; fx.sound(e.o.sound === 'metal' ? 'metal' : 'thud', e.body.translation(), Math.min(0.7, J / 40)); } }
      else if (e.type === 'chunk' && o?.type === 'prop' && J > 55) { e.hp -= J / 110; if (e.hp <= 0) { const l = o.body.linvel(); breakChunk(e, e.center, { x: l.x * 0.5, y: 1, z: l.z * 0.5 }, 0.8); } } } } queue.length = 0;
  if (W.supportAt && W.time > W.supportAt) { W.supportAt = 0; checkSupport(); }
  trimFrags(); }
export function syncWorld() { W.phys.forEachActiveRigidBody(b => { const e = b.userData; if (!e || !e.parts) return; const t = b.translation(); if (t.y < -20) { queue2.push(e); return; } const r = b.rotation(); m5.compose(v.set(t.x, t.y, t.z), q.set(r.x, r.y, r.z, r.w), one); for (const p of e.parts) show(p, m5); }); for (const e of queue2) removeEnt(e); queue2.length = 0;
  if (W.dirty && gi.worker && W.time - (W.giAt || -9) > 0.5) { W.dirty = false; W.giAt = W.time; if (cleared.length) gi.worker.postMessage({ clear: cleared.splice(0) }); } }
const queue2 = [];
/** Put the whole museum back together. */
export function resetWorld() { for (const e of W.frags) if (e.alive) removeEnt(e); W.frags.length = 0; queue.length = 0; cleared.length = 0;
  for (const c of W.chunks) { c.hp = c.hp0; if (!c.alive) { c.alive = true; c.mk(); if (c.voxOff) { for (const i of c.vox) { W.voxCount[i]++; W.vox[i] = c.pal; } c.voxOff = false; } } m5.compose(c.pos, c.rot, one); for (const p of c.parts) show(p, m5); }
  for (const p of W.panes) if (!p.alive) { p.alive = true; p.mk(); show(p.parts[0], p.m); }
  for (const e of W.props) { if (e.alive) removeEnt(e); if (e.voxOff) { for (const i of e.vox) { W.voxCount[i]++; W.vox[i] = e.o.vox[6]; } e.voxOff = false; } spawnProp(e); e.born = W.time; }
  W.broken = 0; W.supportAt = 0; W.dirty = false; gi.worker?.postMessage({ occ: W.vox.slice() }); }
export { R };
