// A building in breakable pieces: made when the car or the player comes near, falls when its support is gone
import * as THREE from 'three';
import { W, R, GR, grp, mat, part, frag, splitWood, prop, defProp, removeEnt } from './world.js';
import { doors } from './walls.js';
import { B, M as MAT } from './core.js';
import { box } from './geo.js';
import { fx } from './fx.js';
import { L, Shape } from './kyla-aine.js';
import { T, scale, uwall, uwedge, ubox, color, eachPart, eachGable, foot, holeParts, doorLeaf, slope, roofTrim, roofShape, roofDark, drawRamp, rampPoints } from './kyla-osat.js';
const V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = Math.random, one = V(1, 1, 1), tmp = new THREE.Matrix4(), sc = V(0, 0, 0), r1 = x => Math.max(0.05, Math.round(x * 10) / 10);
const STAT = grp(GR.STATIC, 0xffff);

/* ---------- what each material breaks into ---------- */
const STONE = { [L.TIILI]: 0x9a4a36, [L.KALKKI]: 0xdad6cb, [L.RAPPAUS]: 0xd9d5ca };
/** Set by breaking masonry with the car, which costs it speed. */
export const drag = { k: 1 };
const off = (M, x, y, z) => M.clone().multiply(mat(x, y, z));
function throwBox(key, m, w, h, d, c, vel, f, o = {}) {
  const v = { x: (vel?.x || 0) * (0.4 + rnd() * 0.6) + (rnd() - 0.5) * 1.6, y: (vel?.y || 0) * 0.5 + rnd() * 1.4, z: (vel?.z || 0) * (0.4 + rnd() * 0.6) + (rnd() - 0.5) * 1.6 };
  frag(key, `ky${w}_${h}_${d}`, () => box(w, h, d, { c: Math.min(0.012, d * 0.2), tu: 1, tv: 1 }), m, c, [w / 2, h / 2, d / 2], { vel: v, ...o });
}
function wallBreak(l, c, w, h) {
  const W2 = r1(w), H2 = r1(h);
  if (STONE[l] !== undefined) return (M, vel, f) => {
    if (W.car && Math.hypot(...['x', 'z'].map(k => W.car.b.linvel()[k])) > 5) drag.k *= 0.8;
    const co = STONE[l], n = f.lite ? 2 : Math.min(7, Math.round(w * h * 5)); for (let i = 0; i < n; i++) throwBox('tiili', off(M, (rnd() - 0.5) * w * 0.8, (rnd() - 0.5) * h * 0.8, 0.03), ...(i < 2 ? [0.5, 0.35, 0.12] : i < 4 ? [0.28, 0.2, 0.12] : [0.27, 0.09, 0.12]), co, vel, f, { density: 1700, spin: 4 });
  };
  if (l === L.POIMU || l === L.PELTI) return (M, vel, f) => { const n = f.lite ? 1 : Math.max(1, Math.round(w / 0.8)); for (let i = 0; i < n; i++) throwBox('lasite', off(M, -w / 2 + w * (i + 0.5) / n, 0, 0.09), r1(w / n), H2, 0.014, color(c), vel, f, { density: 900, spin: 6 }); if (!f.lite) splitWood('puu', W2, 0.05, 0.15, M, 0xc9a878, vel, { ...f, n: 1 }); };
  const [key, tint] = l === L.PUNA ? ['puna', undefined] : l === L.HARMAA ? ['puu', 0x8d8a84] : l === L.HIRSI ? ['hirsi', 0xe8c8a0] : ['maali', c];
  return (M, vel, f) => {
    if (l === L.HIRSI) { const n = Math.max(1, Math.round(h / 0.2)); for (let i = 0; i < n; i++) if (!f.lite || i === 0) splitWood(key, W2, 0.18, 0.17, off(M, 0, -h / 2 + h * (i + 0.5) / n, 0), tint, vel, { ...f, n: f.lite ? 1 : 2, spin: 3 }); return; }
    const flatways = l === L.PANEELI, n = f.lite ? 1 : Math.min(4, Math.max(2, Math.round((flatways ? h : w) / 0.32)));
    for (let i = 0; i < n; i++) { const t = (i + 0.5) / n - 0.5; flatways ? splitWood(key, W2, 0.14, 0.022, off(M, 0, t * h, 0.09), tint, vel, f) : splitWood(key, 0.22, H2, 0.026, off(M, t * w, 0, 0.09), tint, vel, { ...f, n: f.lite ? 1 : undefined }); }
    if (f.lite) return; splitWood('puu', 0.05, H2, 0.15, off(M, (rnd() - 0.5) * w * 0.6, 0, -0.02), 0xc9a878, vel, { ...f, n: 1 });
    if (l !== L.HARMAA && rnd() < 0.6) throwBox('kangas', off(M, 0, 0, -0.03), 0.4, 0.5, 0.1, 0xd6c27c, vel, f, { density: 60, spin: 2 });
  };
}
const planks = (M, vel, f, w, d, n) => { for (let i = 0; i < n; i++) splitWood('puu', r1(w), 0.024, 0.12, off(M, 0, -0.03, ((i + 0.5) / n - 0.5) * d), 0xc4a67e, vel, { ...f, n: f.lite ? 1 : 2 }); };
function roofBreak(r, w, d) {
  if (r.l === L.KATTO) return (M, vel, f) => { for (let i = 0; i < (f.lite ? 1 : 5); i++) throwBox('tiili', off(M, (rnd() - 0.5) * w * 0.8, 0.05, (rnd() - 0.5) * d * 0.8), 0.33, 0.42, 0.025, color(r.c), vel, f, { density: 1600 }); planks(M, vel, f, w, d, f.lite ? 1 : 2); };
  if (r.l === L.HUOPA) return (M, vel, f) => { planks(M, vel, f, w, d, f.lite ? 1 : 3); if (!f.lite) throwBox('kangas', off(M, 0, 0.05, 0), r1(w * 0.7), r1(d * 0.6), 0.012, color(r.c), vel, f, { density: 200 }); };
  return (M, vel, f) => { for (let i = 0; i < (f.lite ? 1 : 2); i++) throwBox('lasite', off(M, (i - 0.5) * w * 0.45, 0.05, 0).multiply(mat(0, 0, 0, Math.PI / 2)), 0.6, r1(d * 0.95), 0.012, color(r.c), vel, f, { density: 900 }); planks(M, vel, f, w, d, f.lite ? 1 : 2); };
}
const whole = (parts, half) => (M, vel, f) => { // small things fly off as they are
  for (const p of parts) {
    const m = M.clone().multiply(p.m), q = new THREE.Quaternion(), t = V(0, 0, 0), s = V(0, 0, 0); m.decompose(t, q, s);
    const v = { x: (vel?.x || 0) * 0.8 + (rnd() - 0.5), y: (vel?.y || 0) * 0.5 + 1, z: (vel?.z || 0) * 0.8 + (rnd() - 0.5) };
    frag('kyla', p.g.key, () => p.g, new THREE.Matrix4().compose(t, q, one), p.c, half.map(x => Math.max(0.02, x)), { vel: v, scale: [s.x, s.y, s.z], density: 500, spin: 4 });
  }
};
const LAP = 0.006; // neighbours overlap a little so that no light comes through the seams
const boxOf = (g, m) => { if (!g.boundingBox) g.computeBoundingBox(); return g.boundingBox.clone().applyMatrix4(m); };

/* ---------- pieces of a plan ---------- */
const wrap = P => P.hard;
function wallPiece(M, w, h, skin, hard, small) {
  const metal = skin.l === L.POIMU, stone = STONE[skin.l] !== undefined;
  return { at: M, half: [w / 2, h / 2, T / 2], parts: [{ g: uwall(skin.l), m: scale(0, 0, 0, w + LAP, h + LAP, T), c: color(skin.c) }], kind: 'wall', hp: hard && stone ? 4.2 : small ? 1 : 1.5, recipe: wallBreak(skin.l, skin.c, w, h), stone, sound: stone ? 'tile' : metal ? 'metal' : 'wood', chip: stone ? STONE[skin.l] : skin.l === L.HARMAA ? 0x8d8a84 : skin.c, dust: stone ? 0xc9beb2 : 0xb7a898 };
}
/** All breakable pieces of a building, in its own frame. */
export function pieces(P) {
  const out = [], hard = wrap(P), small = P.f.area < 40, step = P.st.cw || 1.55;
  const filler = (m, parts, x0, x1, y0, y1, skin) => { if (x1 - x0 > 0.01 && y1 - y0 > 0.01) parts.push({ g: uwall(skin.l), m: m.clone().multiply(scale((x0 + x1) / 2, (y0 + y1) / 2, -T / 2, x1 - x0 + LAP, y1 - y0 + LAP, T)), c: color(skin.c) }); };
  const opening = (m, skin) => (h, x0, x1, y0, y1) => {
    const x = (x0 + x1) / 2, y = (y0 + y1) / 2, b = foot(h, y0, y1), at = m.clone().multiply(mat(x, y, -T / 2)), back = mat(-x, -y, T / 2), parts = [], w = x1 - x0, hh = y1 - y0, [frame, fill] = holeParts(h, x, y0, y1);
    if (!h.door) {
      filler(back, parts, x0, x - h.w / 2, y0, y1, skin); filler(back, parts, x + h.w / 2, x1, y0, y1, skin); filler(back, parts, x - h.w / 2, x + h.w / 2, y0, b, skin); filler(back, parts, x - h.w / 2, x + h.w / 2, b + h.h, y1, skin);
      parts.push({ g: frame.g, m: back.clone().multiply(frame.m), c: frame.c });
      out.push({ at, half: [w / 2, hh / 2, 0.05], off: [0, 0, 0.02], parts, kind: 'win', hp: 0.95, sound: 'wood', chip: h.trim, dust: 0xd9d4c8, panes: [{ m: at.clone().multiply(back).multiply(fill.m), w: h.w - 0.08, h: h.h - 0.08, g: fill.g }], recipe: (M, vel, f) => {
        for (const s of [-1, 1]) { splitWood('maali', 0.1, r1(h.h), 0.05, off(M, s * h.w / 2, b + h.h / 2 - y, 0.08), h.trim, vel, f); if (!f.lite) splitWood('maali', r1(h.w), 0.1, 0.05, off(M, 0, b + h.h / 2 - y + s * h.h / 2, 0.08), h.trim, vel, f); }
        if (w - h.w > 0.3) wallBreak(skin.l, skin.c, (w - h.w) / 2, hh)(off(M, h.w / 2, 0, 0), vel, { ...f, lite: true });
      } }); return;
    }
    // the lintel holds the frame; the sides are walls of their own
    const top = Math.max(0.05, (y1 - b - h.h) / 2 + 0.03), cy = y1 - top - y; filler(back, parts, x - h.w / 2, x + h.w / 2, b + h.h, y1, skin); parts.push({ g: frame.g, m: back.clone().multiply(frame.m), c: frame.c });
    for (const [a, c] of [[x0, x - h.w / 2], [x + h.w / 2, x1]]) if (c - a > 0.14) out.push(wallPiece(m.clone().multiply(mat((a + c) / 2, y, -T / 2)), c - a, hh, skin, hard, small)); else filler(back, parts, a, c, y0, y1, skin);
    out.push({ at, half: [w / 2, top, T / 2], off: [0, cy, 0], parts, kind: 'win', hp: 1.3, sound: 'wood', chip: h.trim, recipe: (M, vel, f) => { for (const s of [-1, 1]) splitWood('maali', 0.1, r1(h.h), 0.06, off(M, s * h.w / 2, b + h.h / 2 - y, 0.08), h.trim, vel, f); splitWood('maali', r1(h.w), 0.1, 0.06, off(M, 0, b + h.h - y, 0.08), h.trim, vel, f); } });
    const lw = r1(h.w - 0.1), lh = h.h - 0.06, leaf = m.clone().multiply(mat(x, y0 + h.h / 2 - 0.02, -0.06));
    if (h.w <= 1.25 && h.door !== 'nosto') { out.push({ door: { m: m.clone().multiply(mat(x - h.w / 2 + 0.05, y0 + h.h / 2 - 0.02, -0.06)), g: fill.g, w: h.w - 0.1, h: lh, c: h.color } }); return; }
    const wooden = h.door === 'pari', n = Math.round(h.w / 0.3); // big doors break where they stand
    out.push({ at: leaf, half: [lw / 2, lh / 2, 0.04], parts: [{ g: fill.g, m: mat(), c: fill.c }], kind: 'win', hp: wooden ? 1.4 : 1.9, sound: wooden ? 'wood' : 'metal', chip: h.color, recipe: (M, vel, f) => {
      if (h.door === 'raita') return throwBox('lasi', M, lw, r1(lh), 0.02, 0xffffff, vel, f);
      for (let i = 0; i < (f.lite ? 2 : n); i++) wooden ? splitWood('puna', 0.26, r1(lh), 0.03, off(M, (i + 0.5) / n * h.w - h.w / 2, 0, 0), undefined, vel, f) : i < 4 && throwBox('lasite', off(M, 0, (i - 1.5) * lh / 4, 0), lw, r1(lh / 4), 0.04, color(h.color), vel, f);
    } });
  };
  for (const w of P.walls) eachPart(w, false, (x0, x1, y0, y1) => { if (y1 - y0 > 0.02) out.push(wallPiece(w.m.clone().multiply(mat((x0 + x1) / 2, (y0 + y1) / 2, -T / 2)), x1 - x0, y1 - y0, w.skin, hard, small)); }, opening(w.m, w.skin));
  for (const g of P.gables) eachGable(g, (a, b, y0, ya, yb) => {
    const lo = Math.min(ya, yb) - y0, hi = Math.max(ya, yb) - y0, w = b - a, parts = []; if (hi < 0.03) return;
    if (lo > 0.01) parts.push({ g: uwall(g.skin.l), m: scale(0, lo / 2, 0, w, lo, T), c: color(g.skin.c) }); if (hi - lo > 0.01) parts.push({ g: uwedge(g.skin.l, yb > ya ? 1 : -1), m: scale(0, lo, 0, w, hi - lo, T), c: color(g.skin.c) });
    const p = wallPiece(g.m.clone().multiply(mat((a + b) / 2, y0, -T / 2)), w, hi, g.skin, hard && STONE[g.skin.l], small); p.parts = parts; p.off = [0, (lo + hi) / 4, 0]; p.half = [w / 2, (lo + hi) / 4, T / 2]; const br = p.recipe; p.recipe = (M, v, f) => br(off(M, 0, (lo + hi) / 4, 0), v, f); out.push(p);
  }, opening(g.m, g.skin));
  for (const r of P.roofs) for (const side of r.mono ? [1] : [1, -1]) {
    const sl = slope(r, side), n = Math.max(1, Math.round((sl.x1 - sl.x0) / Math.max(1.2, step))), full = sl.len - sl.z0, k = Math.max(1, Math.round(full / (P.f.d > 14 ? 2.2 : 1.5))), inner = r.s * Math.hypot(1, r.p);
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const x0 = sl.x0 + (sl.x1 - sl.x0) * i / n, x1 = sl.x0 + (sl.x1 - sl.x0) * (i + 1) / n, z0 = sl.z0 + full * j / k, z1 = sl.z0 + full * (j + 1) / k, c = [(x0 + x1) / 2, sl.t / 2, (z0 + z1) / 2], back = mat(-c[0], -c[1], -c[2]);
      const parts = [{ g: z1 < inner && !r.small ? roofDark(r) : roofShape(r), m: scale(0, 0, 0, x1 - x0 + LAP, sl.t, z1 - z0 + LAP), c: color(0xffffff) }]; for (const t of roofTrim(r, sl, x0, x1, z0, z1)) parts.push({ g: t.g, m: back.clone().multiply(t.m), c: t.c });
      out.push({ at: sl.m.clone().multiply(mat(...c)), half: [(x1 - x0) / 2, sl.t / 2, (z1 - z0) / 2], parts, kind: 'roof', hp: 1.1, sound: r.l === L.KATTO ? 'tile' : r.l === L.HUOPA ? 'wood' : 'metal', dust: 0x9a8f82, chip: r.c, recipe: roofBreak(r, x1 - x0, z1 - z0) });
    }
  }
  for (const b of P.bits) {
    const at = b.m || mat(...b.at), o = { at, half: b.half, off: b.off, parts: b.parts, kind: b.kind === 'rail' ? 'post' : b.kind, hp: b.hp ?? 0.9, sound: b.stone ? 'tile' : 'wood', chip: b.wood || b.stone || 0x999999, dust: b.stone || undefined };
    if (b.thin) o.recipe = whole(b.parts, [0.05, 1.2, 0.05]);
    else if (b.stone) o.recipe = (M, vel, f) => { const [hx, hy] = b.half; for (let i = 0; i < (f.lite ? 2 : 8); i++) throwBox('tiili', off(M, (rnd() - 0.5) * hx, (i + 0.5) / 8 * hy * 2 + (b.off ? 0 : -hy), (rnd() - 0.5) * hx), 0.26, 0.16, 0.2, b.stone, vel, f, { density: 1600 }); };
    else o.recipe = (M, vel, f) => { if (!b.rail) return splitWood('maali', 0.12, r1(b.half[1] * 2), 0.12, M, b.wood, vel, f); splitWood('maali', r1(b.half[0] * 2), 0.05, 0.09, off(M, 0, 0.45, 0), b.wood, vel, f); for (let i = 0; i < (f.lite ? 2 : 6); i++) splitWood('maali', 0.03, 0.9, 0.03, off(M, (i / 5 - 0.5) * b.half[0] * 1.8, 0, 0), b.wood, vel, { ...f, n: 1 }); };
    out.push(o);
  }
  for (const s of P.stat) if (s.loose) {
    const bb = boxOf(s.g, new THREE.Matrix4()), c = bb.getCenter(V(0, 0, 0)), e = bb.getSize(V(0, 0, 0)), t = V(0, 0, 0), q = new THREE.Quaternion(), k = V(1, 1, 1); s.m.decompose(t, q, k);
    const parts = [{ g: s.g, m: scale(0, 0, 0, k.x, k.y, k.z), c: s.c }], half = [e.x * k.x / 2, e.y * k.y / 2, Math.max(0.05, e.z * k.z / 2)]; out.push({ at: new THREE.Matrix4().compose(t, q, one), half, off: [c.x * k.x, c.y * k.y, c.z * k.z], parts, kind: 'win', hp: 0.6, sound: 'metal', chip: 0xc0c0bc, recipe: whole(parts, half) });
  }
  return out;
}

/* ---------- standing near ---------- */
const LIMIT = { wall: 2.2, win: 2.2, roof: 4.5, post: 1.6 };
const Q0 = new THREE.Quaternion();
export class Standing {
  constructor(P, gone) { this.P = P; this.gone = gone; this.list = []; this.props = []; this.fixed = []; this.show = []; this.done = false; this.checkAt = 0; }
  /** Put the pieces up a few at a time. */
  *build() {
    const P = this.P, all = pieces(P); yield;
    for (const s of P.stat) if (!s.loose) { const p = part('kyla', s.g.key, () => s.g, tmp, undefined); p.color = s.c; p.id = B.kyla.put(p.geo, new THREE.Matrix4().multiplyMatrices(P.m, s.m), s.c); this.show.push(p); }
    if (P.ramps.length) { const s = new Shape(); for (const r of P.ramps) drawRamp(s, r); const m = this.extra = new THREE.Mesh(s.done(), MAT.kyla); m.matrixAutoUpdate = false; m.matrix.copy(P.m); m.receiveShadow = true; B.kyla.parent.add(m); }
    this.ground(); yield;
    for (let i = 0; i < all.length; i++) {
      const o = all[i]; if (o.door) { if (!this.gone.has(i)) this.door(o.door, i); } else this.piece(o, i); if (i % 8 === 7) yield;
    }
    this.done = true;
  }
  ground() { // floor and steps; the car gets a slope instead of a stone edge
    const { P } = this, solid = (m, hx, hy, hz, groups) => { const t = V(0, 0, 0), q = new THREE.Quaternion(); m.decompose(t, q, sc); this.fixed.push(W.phys.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(t.x, t.y, t.z).setRotation(q).setCollisionGroups(groups).setFriction(0.85))); };
    const low = -P.low < 1.35;
    for (const b of P.boxes) {
      solid(P.m.clone().multiply(mat(b.x, (b.y0 + b.y1) / 2, b.z)), b.hx, (b.y1 - b.y0) / 2, b.hz, low ? grp(GR.STATIC, 0xffff & ~GR.CAR) : STAT);
      if (!low) continue; const pts = [], run = Math.min(3.4, -P.low * 3); for (const [y, d] of [[0, 0], [P.low + 0.2, run]]) for (const x of [-1, 1]) for (const z of [-1, 1]) { const v = V(b.x + x * (b.hx + d), y, b.z + z * (b.hz + d)).applyMatrix4(P.m); pts.push(v.x, v.y, v.z); }
      const h = R.ColliderDesc.convexHull(new Float32Array(pts)); if (h) this.fixed.push(W.phys.createCollider(h.setCollisionGroups(grp(GR.STATIC, GR.CAR)).setFriction(0.9)));
    }
    for (const s of P.steps) solid(P.m.clone().multiply(s.m).multiply(mat(s.x, (s.y0 + s.y1) / 2, s.z)), s.hx, (s.y1 - s.y0) / 2, s.hz, grp(GR.STATIC, 0xffff & ~GR.CAR));
    for (const r of P.ramps) { const d = R.ColliderDesc.convexHull(new Float32Array(Object.values(rampPoints(r)).flatMap(p => V(...p).applyMatrix4(P.m).toArray()))); if (d) this.fixed.push(W.phys.createCollider(d.setCollisionGroups(STAT).setFriction(0.9))); }
    if (P.flat) { const h = P.flat; for (const c of hull(h.pts)) { const v = c.flatMap(q => [0, -0.4].flatMap(y => { const t = V(q[0], y, q[1]).applyMatrix4(P.m); return [t.x, t.y, t.z]; })), d = R.ColliderDesc.convexHull(new Float32Array(v)); if (d) this.fixed.push(W.phys.createCollider(d.setCollisionGroups(STAT))); } }
  }
  piece(o, i) {
    const M = new THREE.Matrix4().multiplyMatrices(this.P.m, o.at), pos = V(0, 0, 0), rot = new THREE.Quaternion(), self = this; M.decompose(pos, rot, sc);
    const c = { type: 'chunk', i, pos, rot, half: o.half, off: o.off || [0, 0, 0], kind: o.kind, hp: o.hp, hp0: o.hp, sound: o.sound, chip: o.chip, dust: o.dust, alive: false, panes: [], src: o, home: this, parts: o.parts.map(p => { const q = part('kyla', p.g.key, () => p.g, p.m, undefined); q.color = p.c; return q; }) };
    c.recipe = (m, vel, f) => { self.lose(c); o.recipe(m, vel, f); };
    // masonry only gives way to a real run-up, or to many blows on foot
    if (o.stone && this.P.hard) Object.defineProperty(c, 'type', { get: () => { const v = Math.abs(W.car?.speed || 0); return v > 0.5 && v < 9.5 ? 'muuri' : 'chunk'; } });
    c.center = V(...c.off).applyQuaternion(rot).add(pos); // support works in the building's own frame
    c.lc = V(...c.off).applyMatrix4(o.at); const e = o.at.elements, h = o.half; c.le = [0, 1, 2].map(k => Math.abs(e[k]) * h[0] + Math.abs(e[k + 4]) * h[1] + Math.abs(e[k + 8]) * h[2]); c.ext = V(...c.le);
    for (const p of o.panes || []) this.pane(p, c, i); this.list[i] = c; if (!this.gone.has(i)) this.raise(c);
  }
  raise(c) {
    c.alive = true; c.hp = c.hp0; tmp.compose(c.pos, c.rot, one); const m = new THREE.Matrix4(); for (const p of c.parts) if (p.id < 0) p.id = p.b.put(p.geo, m.multiplyMatrices(tmp, p.local), p.color);
    const [x, y, z] = c.half; c.col = W.phys.createCollider(R.ColliderDesc.cuboid(x, y, z).setTranslation(c.center.x, c.center.y, c.center.z).setRotation(c.rot).setCollisionGroups(STAT).setFriction(0.7)); W.ents.set(c.col.handle, c);
    for (const p of c.panes) if (!p.alive && !this.gone.has(p.key)) p.raise();
  }
  pane(o, c, i) {
    const m = new THREE.Matrix4().multiplyMatrices(this.P.m, o.m), t = V(0, 0, 0), r = new THREE.Quaternion(); m.decompose(t, r, sc); const q = part('kyla', o.g.key, () => o.g, new THREE.Matrix4(), undefined), key = 'l' + i;
    const p = { type: 'pane', key, m, w: o.w, h: o.h, center: t, parts: [q], alive: false, raise() { p.alive = true; q.id = q.b.put(q.geo, m, q.color); p.col = W.phys.createCollider(R.ColliderDesc.cuboid(o.w / 2, o.h / 2, 0.012).setTranslation(t.x, t.y, t.z).setRotation(r).setCollisionGroups(STAT).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(60)); W.ents.set(p.col.handle, p); } };
    c.panes.push(p);
  }
  door(d, i) {
    const name = `kylaovi${d.g.key}_${d.c}`, k = `ko${d.g.key}`; void k;
    defProp(name, b => b.geo('kyla', d.c, d.g.key, () => d.g, [d.w / 2, d.h / 2, 0.03], d.w / 2, 0, 0, 0, 0, 0, { br: 'wood' }), { hp: 26, imp: 60, sound: 'wood', fixed: 1, chip: d.c });
    const m = new THREE.Matrix4().multiplyMatrices(this.P.m, d.m), p = V(0, 0, 0).setFromMatrixPosition(m), y0 = new THREE.Euler().setFromRotationMatrix(m, 'YXZ').y, e = prop(name, p.x, p.y, p.z, y0);
    for (const s of e.src || e.T.src) s.matKey = 'maali'; // splinters of the door come from the common paint
    e.door = { p, y0, a: 0, t: 0, dir: 1, open0: 0 }; e.vkey = i; doors.push(e); this.props.push(e);
  }
  /** A piece is gone: remember it and look at what it carried. */
  lose(c) { this.gone.add(c.i); if (!this.P.flat) this.checkAt = this.checkAt || W.time + 0.12; }
  /** Remember broken panes and doors, and let unsupported pieces fall. */
  step() {
    if (this.checkAt && W.time > this.checkAt) { this.checkAt = 0; this.support(); }
  }
  note() { for (const c of this.list) if (c) for (const p of c.panes) if (!p.alive) this.gone.add(p.key); for (const e of this.props) if (!e.alive || !e.fixed) this.gone.add(e.vkey); return this.gone.size > 0; }
  link() {
    const C = this.C = this.list.filter(Boolean), s = 0.08; for (const c of C) c.nb = [];
    const o = [...C].sort((a, b) => a.lc.x - a.le[0] - b.lc.x + b.le[0]);
    for (let i = 0; i < o.length; i++) for (let j = i + 1; j < o.length; j++) {
      const a = o[i], b = o[j]; if (b.lc.x - b.le[0] > a.lc.x + a.le[0] + s) break;
      const dx = Math.abs(a.lc.x - b.lc.x) - a.le[0] - b.le[0], dy = Math.abs(a.lc.y - b.lc.y) - a.le[1] - b.le[1], dz = Math.abs(a.lc.z - b.lc.z) - a.le[2] - b.le[2];
      if (dx < s && dy < s && dz < s && (dx < -0.03) + (dy < -0.03) + (dz < -0.03) >= (a.kind === 'win' || b.kind === 'win' || a.kind === 'post' || b.kind === 'post' ? 1 : 2)) { a.nb.push(b); b.nb.push(a); }
    }
    for (const c of C) { c.cost = c.lc.y - c.le[1] < 0.12 ? 0 : Infinity; } this.walk(() => true); for (const c of C) c.max = Math.max(LIMIT[c.kind] ?? 2.5, Number.isFinite(c.cost) ? c.cost * 1.35 + 1.1 : Infinity);
  }
  walk(ok) { // cheapest way down to the ground: free going up, dear sideways and hanging
    const S = 0.25, bucket = [this.C.filter(c => c.cost === 0 && ok(c))];
    for (let k = 0; k < bucket.length; k++) { const l = bucket[k]; if (l) for (let i = 0; i < l.length; i++) { const a = l[i]; if (Math.floor(a.cost / S) !== k) continue; for (const b of a.nb) { if (!ok(b)) continue; const dy = b.lc.y - a.lc.y, dh = Math.hypot(b.lc.x - a.lc.x, b.lc.z - a.lc.z), c = a.cost + (dy > 0.25 && b.kind !== 'roof' ? 0.02 : dh) + (dy < -0.25 && b.kind !== 'roof' ? 3 : 0); if (c < b.cost - 1e-4) { b.cost = c; const n = Math.floor(c / S); (bucket[n] || (bucket[n] = [])).push(b); } } } }
  }
  support() {
    if (!this.done) { this.checkAt = W.time + 0.2; return; } if (!this.C) this.link(); let n = 0;
    for (const c of this.C) c.cost = c.alive && c.lc.y - c.le[1] < 0.12 ? 0 : Infinity; this.walk(c => c.alive);
    for (const c of this.C) if (c.alive && c.cost > c.max) { this.drop(c); if (++n > 24) { this.checkAt = W.time + 0.05; break; } }
    if (n) this.checkAt = this.checkAt || W.time + 0.15;
  }
  hide(c) { for (const p of c.parts) if (p.id >= 0) { p.b.deleteInstance(p.id); p.id = -1; } if (c.col) { W.ents.delete(c.col.handle); W.phys.removeCollider(c.col, true); c.col = null; } c.alive = false; }
  hidePane(p) { if (!p.alive) return; this.hide(p); }
  drop(c) { // comes down in one piece and breaks where it lands
    this.lose(c); for (const p of c.panes) if (p.alive) { this.hidePane(p); this.gone.add(p.key); }
    const ids = c.parts.map(p => p.id); if (W.dyn.size > W.maxFrags) { this.hide(c); return; }
    c.parts.forEach(p => { p.id = -1; }); this.hide(c);
    const h = c.half.map(x => x * 0.94), b = W.phys.createRigidBody(R.RigidBodyDesc.dynamic().setTranslation(c.pos.x, c.pos.y, c.pos.z).setRotation(c.rot).setAngvel({ x: rnd() - 0.5, y: 0, z: rnd() - 0.5 }));
    const k = W.phys.createCollider(R.ColliderDesc.cuboid(...h).setTranslation(...c.off).setDensity(320).setCollisionGroups(grp(GR.FRAG, GR.STATIC | GR.FRAG | GR.CAR | GR.PROP)).setActiveEvents(R.ActiveEvents.CONTACT_FORCE_EVENTS).setContactForceEventThreshold(3000), b);
    const e = { type: 'fall', body: b, col: k, chunk: c, parts: c.parts.map((p, i) => ({ ...p, id: ids[i] })), alive: true, born: W.time }; b.userData = e; W.ents.set(k.handle, e); W.dyn.add(e); W.frags.push(e); if (rnd() < 0.15) fx.creak(c.center);
  }
  *remove() {
    if (this.extra) { this.extra.removeFromParent(); this.extra.geometry.dispose(); }
    for (const p of this.show) p.b.deleteInstance(p.id); this.show = []; for (const c of this.fixed) W.phys.removeCollider(c, false); this.fixed = [];
    for (const e of this.props) { if (e.alive) removeEnt(e); const i = W.props.indexOf(e), j = doors.indexOf(e); if (i >= 0) W.props.splice(i, 1); if (j >= 0) doors.splice(j, 1); } this.props = [];
    let n = 0; for (const c of this.list) { if (!c) continue; for (const p of c.panes) this.hidePane(p); if (c.alive) this.hide(c); if (++n % 24 === 0) yield; } this.list = [];
  }
  /** Whole again. resetWorld has already put the doors back. */
  reset() { this.gone.clear(); this.checkAt = 0; for (const c of this.list) if (c) { if (!c.alive) this.raise(c); c.hp = c.hp0; for (const p of c.panes) if (!p.alive) p.raise(); } }
  /** Pieces still in place, for drawing the ruin as one mesh. */
  static standing(P, gone) { const out = P.stat.filter(s => !s.loose).map(s => ({ g: s.g, m: s.m, c: s.c })); pieces(P).forEach((o, i) => { if (gone.has(i)) return; if (o.door) { out.push({ g: o.door.g, m: o.door.m.clone().multiply(mat(o.door.w / 2, 0, 0)), c: color(o.door.c) }); return; } for (const p of o.parts) out.push({ g: p.g, m: o.at.clone().multiply(p.m), c: p.c }); if (!gone.has('l' + i)) for (const p of o.panes || []) out.push({ g: p.g, m: p.m, c: color(0xffffff) }); }); return out; }
}
/** Convex slices of a flat building's outline, for its floor. */
function hull(pts) { const T2 = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), []); return T2.map(t => t.map(i => pts[i])); }
void ubox; void doorLeaf; void Q0;
