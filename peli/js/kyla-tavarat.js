// Things along the roads and in the yards: what each looks like and how it comes apart
import * as THREE from 'three';
import { W, R, defProp, prop, mat, frag, splitWood } from './world.js';
import { box } from './geo.js';
import { cards } from './trees.js';
import { L, Shape, shape, rgb } from './kyla-aine.js';
import { signPlate } from './kyla-kyltit.js';
import { rng } from './geo.js';

const PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z);
const GREYWOOD = 0x9a948a, OLD = 0xb8aa94, WHITE = 0xf0eee6, STEEL = 0x9a9c9c, IRON = 0x2c2d2e;

/* ---------- builder: draws one merged shape and lists the bodies that hit things ---------- */
class Maker {
  constructor() { this.s = new Shape(); this.solids = []; this.leaves = []; }
  /** Board or beam with its grain along the longest side. o: rx ry rz, as (material of the splinters), ghost, la */
  wood(w, h, d, x, y, z, hex, o = {}) {
    const m = mat(x, y, z, o.rx, o.ry, o.rz), own = w >= h && w >= d ? 0 : h >= d ? 1 : 2;
    this.s.box(w, h, d, 0, 0, 0, o.la ?? L.PUU, rgb(hex), { m, own, ou: x * 1.3, ov: z + y });
    if (!o.ghost) this.solid(m, [w / 2, h / 2, d / 2], { as: o.as || 'puu', c: hex, own });
    return this;
  }
  /** Painted board. */
  paint(w, h, d, x, y, z, hex, o = {}) { return this.wood(w, h, d, x, y, z, hex, { la: L.MAALI, as: 'maali', ...o }); }
  /** Smooth sheet or plastic, only for looks. */
  smooth(w, h, d, x, y, z, hex, o = {}) { this.s.box(w, h, d, 0, 0, 0, o.la ?? L.SILEA, rgb(hex), { m: mat(x, y, z, o.rx, o.ry, o.rz), own: 0 }); return this; }
  bar(r, h, x, y, z, hex, o = {}) {
    this.s.cyl(r, h, o.seg || 8, 0, 0, 0, o.la ?? L.SILEA, rgb(hex), { m: mat(x, y, z, o.rx, o.ry, o.rz), r2: o.r2, ends: o.ends, endLayer: o.endLayer, endCol: o.endCol });
    return this;
  }
  solid(m, half, o = {}) { this.solids.push({ m, half, br: 'wood', ...o }); return this; }
  /** Body with nothing left of it afterwards. */
  hit(w, h, d, x, y, z, o = {}) { return this.solid(mat(x, y, z, o.rx, o.ry, o.rz), [w / 2, h / 2, d / 2], { br: 'gone', ...o }); }
  /** A part that flies off in one piece. */
  whole(g, half, x, y, z, o = {}) {
    const m = mat(x, y, z, o.rx, o.ry, o.rz); this.s.add(g, m, o.c === undefined ? undefined : new THREE.Color(o.c));
    return this.solid(m, half, { br: 'whole', g, c: o.c });
  }
  tuft(list) { this.leaves.push(...list); return this; }
}
const kinds = new Map();
/** name: may carry details after colons (postit:4:2); make(b, ...details) */
export function item(name, make, o = {}) { kinds.set(name, { make, o }); }
const made = new Map();
export function kind(name) {
  let k = made.get(name); if (k) return k;
  const [base, ...args] = name.split(':'), d = kinds.get(base), b = new Maker();
  d.make(b, ...args);
  const g = b.s.done(); g.key = 'e' + name;
  let leaf = null; if (b.leaves.length) { leaf = leafShape(b.leaves); leaf.key = 'l' + name; }
  const o = typeof d.o === 'function' ? d.o(...args) : d.o; g.computeBoundingSphere();
  k = { name, g, leaf, solids: b.solids, o, r: o.r ?? g.boundingSphere.radius }; made.set(name, k);
  defProp('kyla:' + name, p => {
    p.add('kyla', g.key, () => g, mat(), undefined, null, [0, 0, 0], 'gone');
    if (leaf) p.add('kylaL', leaf.key, () => leaf, mat(), undefined, null, [0, 0, 0], 'gone');
    for (const s of b.solids) {
      const [w, h, l] = s.half.map(x => x * 2), key = s.g ? s.g.key : `kb${w.toFixed(2)}_${h.toFixed(2)}_${l.toFixed(2)}`;
      p.add(null, key, s.g ? () => s.g : () => box(w, h, l, { c: 0.004, grain: s.own }), s.m, s.c, s.shape || 'box', s.half, s.br);
    }
  }, o);
  return k;
}
/** Put the real, breakable thing in the world. */
export function raise(rec) {
  const k = kind(rec.name), e = prop('kyla:' + rec.name, rec.x, rec.y, rec.z, rec.ry, { rx: rec.rx, rz: rec.rz });
  const first = k.leaf ? 2 : 1; const src = e.src || e.T.src; k.solids.forEach((s, i) => { src[first + i].matKey = s.g ? 'kyla' : s.as || 'puu'; });
  e.onBreak = () => { k.o.snap?.(e, rec); rec.cut?.(); };
  return e;
}
function leafShape(list) {
  const g = cards(list.map(l => ({ ...l, n0: l.n0 || (v => V(v.x, Math.abs(v.y) + 0.4, v.z).normalize()) })), (x, y) => [x, y]);
  const n = g.attributes.position.count, c = new Float32Array(n * 3); let i = 0;
  for (const l of list) for (let k = 0; k < 6; k++, i++) c.set(l.c || [1, 1, 1], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
export { bush, fly, V, PI, GREYWOOD, OLD, WHITE, STEEL, IRON };
/** A cloud of leaf cards: w x h x d round (x, y, z). */
function bush(b, n, w, h, d, x, y, z, seed, col, size = 0.5, square) {
  const q = rng(seed), out = [];
  for (let i = 0; i < n; i++) {
    let p; do p = V(q() * 2 - 1, q() * 2 - 1, q() * 2 - 1); while (!square && p.lengthSq() > 1);
    if (!square) p.setLength(0.55 + 0.45 * p.length()); else if (q() < 0.75) p.z = Math.sign(p.z) * (0.75 + 0.25 * q());
    const c = V(x + p.x * w / 2, y + p.y * h / 2, z + p.z * d / 2), s = size * (0.75 + 0.5 * q()), k = 0.7 + 0.45 * q() + 0.15 * p.y, nn = V(p.x / w, 0.35 + p.y / h, p.z / d).normalize();
    out.push({ m: new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler((q() - 0.3) * 1.6, q() * 6.28, (q() - 0.5) * 1.4, 'YXZ')).setPosition(c.x, c.y - s * 0.4, c.z), w: s, h: s * 1.1, n0: () => nn, bend: q() - 0.5, c: col.map(v => v * k) });
  }
  b.tuft(out);
}

/* ---------- poles ---------- */
const POLE = 0x8f7f69;
function pole(b, arm, lamp) {
  b.bar(0.125, 9, 0, 4.0, 0, POLE, { la: L.PUU, r2: 0.085, seg: 9 }).hit(0.24, 9, 0.24, 0, 4, 0);
  if (arm) { b.smooth(1.5, 0.09, 0.09, 0, 8.05, 0, 0x7d8282); for (const x of [-0.65, 0, 0.65]) { b.bar(0.035, 0.16, x, x ? 8.17 : 8.6, 0, 0x6b3a22, { seg: 7 }); b.bar(0.06, 0.03, x, x ? 8.2 : 8.63, 0, 0x6b3a22, { seg: 8 }); } }
  else { b.smooth(0.1, 0.12, 0.16, 0, 7.9, 0.13, IRON); }
  if (lamp) { b.bar(0.025, 1.7, 0, 7.35, 0.95, STEEL, { rx: PI / 2 - 0.12, seg: 6 }); b.smooth(0.2, 0.09, 0.5, 0, 7.42, 1.9, 0xb9bcbc, { rx: -0.1 }); b.smooth(0.15, 0.03, 0.34, 0, 7.365, 1.93, 0xe9e6d8, { rx: -0.1 }); }
  b.smooth(0.16, 0.22, 0.012, 0, 1.9, 0.12, 0xd9b400);
}
const half = (key, from, to, ends) => shape(key, s => {
  const l = to - from, r = y => 0.125 - 0.04 * (y + 0.5) / 9; s.cyl(r(from), l, 9, 0, 0, 0, L.PUU, rgb(POLE), { r2: r(to) });
  if (ends) for (let i = 0; i < 6; i++) { const a = i * 1.05; s.box(0.03, 0.3 + (i % 3) * 0.12, 0.03, Math.cos(a) * 0.07, ends * (l / 2 + 0.1), Math.sin(a) * 0.07, L.PUU, rgb(0xd8b88a), { own: 1 }); }
});
function snapPole(e, rec) { // breaks near the ground: a stump stays, the rest comes down
  const M = new THREE.Matrix4().compose(V(rec.x, rec.y, rec.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rec.ry, 0)), V(1, 1, 1));
  const v = W.car?.b.linvel() || { x: 0, z: 0 }, h = 0.75, put = (g, y, l, vel, spin) => frag('kyla', g.key, () => g, M.clone().multiply(mat(0, y, 0)), undefined, [0.11, l / 2, 0.11], { vel, spin, density: 420 });
  const top = half('pylvasyla', h, 8.5, -1); put(top, (h + 8.5) / 2, 7.4, { x: v.x * 0.25, y: 0.3, z: v.z * 0.25 }, 0.25);
  rec.stump = W.phys.createCollider(R.ColliderDesc.cuboid(0.1, 0.5, 0.1).setTranslation(rec.x, rec.y + 0.1, rec.z).setCollisionGroups((1 << 16) | (0xffff & ~16)));
}
const POLEO = { fixed: 1, hp: 90, imp: 200, mass: 150, sound: 'wood', chip: POLE, snap: snapPole, r: 0.5 };
item('pylvas', (b, arm, lamp) => pole(b, +arm, +lamp), POLEO);
item('kanto', b => b.s.add(half('pylvaskanto', -0.5, 0.75, 1), mat(0, 0.125, 0)));
item('lamppu', b => { // steel street lamp
  b.bar(0.07, 6.5, 0, 3.1, 0, STEEL, { r2: 0.045, seg: 9 }).hit(0.13, 6.4, 0.13, 0, 3.1, 0);
  b.bar(0.03, 1.4, 0, 6.42, 0.66, STEEL, { rx: PI / 2 - 0.14, seg: 7 }); b.smooth(0.24, 0.1, 0.62, 0, 6.52, 1.5, 0xa9acac, { rx: -0.1 }); b.smooth(0.18, 0.03, 0.42, 0, 6.465, 1.52, 0xe9e6d8, { rx: -0.1 }); b.smooth(0.12, 0.4, 0.02, 0, 0.9, 0.065, 0x707374);
}, { fixed: 1, hp: 80, mass: 60, sound: 'metal', r: 0.4, snap: (e, rec) => fly('lamppu', rec, 3.1, [0.07, 3.1, 0.07]) });
/** The whole thing leaves its foot and tumbles away. */
function fly(name, rec, y, hs, spin = 1.2) {
  const k = kind(rec.name), g = shape('fl' + rec.name, s => s.add(k.g, mat(0, -y, 0))), v = W.car && Math.hypot(W.car.b.linvel().x, W.car.b.linvel().z) > 2 ? W.car.b.linvel() : { x: 0, z: 0 };
  const m = new THREE.Matrix4().compose(V(rec.x, rec.y, rec.z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rec.rx || 0, rec.ry, rec.rz || 0, 'YXZ')), V(1, 1, 1)).multiply(mat(0, y, 0));
  frag('kyla', g.key, () => g, m, undefined, hs, { vel: { x: v.x * 0.7, y: 2, z: v.z * 0.7 }, spin, density: 700 });
}

/* ---------- signs ---------- */
const post = (b, h) => b.bar(0.03, h, 0, h / 2 - 0.2, 0, STEEL, { seg: 8 }).hit(0.07, h, 0.07, 0, h / 2 - 0.2, 0);
const signFly = { fixed: 1, hp: 30, mass: 14, sound: 'metal', chip: STEEL, r: 0.35, snap: (e, rec) => fly('kyltti', rec, 1.3, [0.12, 1.35, 0.03], 3) };
item('merkki', (b, type, text) => { // one or more plates on a post, facing +z
  post(b, 2.75); const p = signPlate(type, text); b.s.add(p.g, mat(0, 2.5 - p.h / 2 + 0.05, 0.045)); b.hit(p.w * 0.8, p.h * 0.8, 0.04, 0, 2.5 - p.h / 2, 0.04);
}, signFly);
item('paikannimi', (b, text) => { // place name on two posts
  const p = signPlate('paikka', text); for (const k of [-1, 1]) { b.bar(0.03, 2.2, k * (p.w / 2 - 0.25), 0.9, 0, STEEL).hit(0.07, 2.2, 0.07, k * (p.w / 2 - 0.25), 0.9, 0); }
  b.s.add(p.g, mat(0, 1.7, 0.045)); b.hit(p.w, p.h, 0.03, 0, 1.7, 0.045);
}, { ...signFly, mass: 30, snap: (e, rec) => fly('paikannimi', rec, 1.2, [0.6, 1.0, 0.04], 2) });
item('katukyltti', (b, a, turn, c) => { // street names: a runs along x, c turned by `turn` degrees
  post(b, 2.9); const p = signPlate('nimi', a, true); b.s.add(p.g, mat(p.w / 2 + 0.03, 2.5, 0)); b.hit(p.w, 0.2, 0.03, p.w / 2, 2.5, 0);
  if (c) { const q = signPlate('nimi', c, true), t = +turn * PI / 180; b.s.add(q.g, mat(Math.cos(t) * (q.w / 2 + 0.03), 2.26, -Math.sin(t) * (q.w / 2 + 0.03), 0, t)); }
}, signFly);
item('katos', b => { // bus shelter: boarded back and sides, open towards +z
  const c = 0x7b3427, w = 2.6, d = 1.5;
  for (const [x, z] of [[-w / 2, -d / 2], [w / 2, -d / 2], [-w / 2, d / 2], [w / 2, d / 2]]) b.paint(0.09, 2.3, 0.09, x, 1.1, z, WHITE);
  for (let i = 0; i < 9; i++) b.paint(w, 0.2, 0.024, 0, 0.3 + i * 0.205, -d / 2 - 0.05, c, { ghost: i % 3 !== 1 });
  for (const k of [-1, 1]) for (let i = 0; i < 9; i++) b.paint(0.024, 0.2, d - 0.1, k * (w / 2 + 0.05), 0.3 + i * 0.205, 0, c, { ghost: i % 3 !== 1 });
  b.smooth(w + 0.6, 0.05, d + 0.7, 0, 2.36, 0.05, 0x3a3c3f, { la: L.PELTI, rx: -0.12 }); b.hit(w + 0.5, 0.06, d + 0.6, 0, 2.36, 0.05, { rx: -0.12, br: 'wood', as: 'lasite', c: 0x3a3c3f });
  b.wood(w - 0.2, 0.05, 0.32, 0, 0.5, -d / 2 + 0.2, OLD); b.smooth(w, 0.08, d, 0, 0.0, 0, 0xa9a6a0, { la: L.RAPPAUS });
}, { fixed: 1, hp: 140, mass: 260, sound: 'wood', r: 1.7 });

/* ---------- mailboxes ---------- */
const BOX = [0x2f5a3c, 0xe9e7df, 0xd8791f, 0x3c3e40, 0x9a2f24, 0x2f5a3c, 0x8c9092, 0x24507e];
const mailbox = c => shape('laatikko' + c, s => {
  const k = rgb(BOX[c]); s.box(0.27, 0.3, 0.38, 0, 0.15, 0, L.SILEA, k, { own: 0 });
  s.box(0.29, 0.03, 0.42, 0, 0.315, 0.01, L.SILEA, k, { own: 0, m: mat(0, 0, 0, 0.09) }); s.box(0.2, 0.02, 0.006, 0, 0.24, 0.192, L.SILEA, [0.02, 0.02, 0.02], { own: 0 });
  s.box(0.09, 0.05, 0.006, 0, 0.09, 0.192, L.SILEA, [0.8, 0.8, 0.78], { own: 0 });
});
item('postit', (b, n, seed) => { // row of boxes on a rail; +z is where the post car stops
  n = +n; const q = rng(+seed * 7 + n), w = n * 0.36, h = 0.95;
  for (const x of n > 1 ? [-w / 2 + 0.12, w / 2 - 0.12] : [0]) b.wood(0.09, h + 0.4, 0.09, x, h / 2 - 0.2, -0.05, GREYWOOD);
  b.wood(Math.max(0.3, w), 0.05, 0.3, 0, h, 0, OLD);
  for (let i = 0; i < n; i++) { const c = Math.floor(q() * BOX.length); b.whole(mailbox(c), [0.135, 0.16, 0.19], (i + 0.5 - n / 2) * 0.36, h + 0.03, 0.02, { ry: (q() - 0.5) * 0.08 }); }
}, n => ({ fixed: 1, hp: 26, mass: 14 + n * 4, sound: 'metal', r: 0.3 + n * 0.17 }));

/* ---------- fences and gates: 3 m long, along x ---------- */
item('lauta-aita', (b, hex) => { // upright boards
  const c = parseInt(hex, 16); for (const x of [-1.5, 0]) b.paint(0.09, 1.25, 0.09, x, 0.45, -0.05, c); for (const y of [0.25, 0.8]) b.paint(3, 0.09, 0.035, 0, y, 0, c);
  for (let i = 0; i < 22; i++) b.paint(0.09, 0.95, 0.02, -1.45 + i * 0.137, 0.52, 0.03, c, { ghost: i % 3 });
}, { fixed: 1, hp: 24, mass: 26, sound: 'wood', r: 1.5 });
item('vinoaita', b => { // slanted poles, the old way
  for (const x of [-1.5, 0]) for (const z of [-0.09, 0.09]) b.bar(0.03, 1.7, x, 0.6, z, GREYWOOD, { la: L.PUU, seg: 6 }).hit(0.07, 1.7, 0.07, x, 0.6, z, { br: 'wood', as: 'puu', c: GREYWOOD });
  for (let i = 0; i < 8; i++) { const y = 0.18 + i * 0.155; b.bar(0.035, 3.3, (i % 2) * 0.1, y, 0, i % 3 ? GREYWOOD : OLD, { la: L.PUU, seg: 6, rz: PI / 2 - 0.13, r2: 0.022 }); if (i % 2) b.solid(mat(0, y, 0, 0, 0, -0.13), [1.6, 0.03, 0.03], { as: 'puu', c: GREYWOOD }); }
}, { fixed: 1, hp: 22, mass: 30, sound: 'wood', r: 1.6 });
item('lanka-aita', b => { // posts and wire round a pasture, 6 m
  b.wood(0.09, 1.6, 0.09, -3, 0.45, 0, GREYWOOD); b.wood(0.07, 1.4, 0.07, 0, 0.4, 0, GREYWOOD);
  for (const y of [0.35, 0.72, 1.08]) b.smooth(6, 0.009, 0.009, 0, y, 0.045, 0x8d9090);
}, { fixed: 1, hp: 14, mass: 12, sound: 'wood', r: 3 });
item('portti', b => { // farm gate, 3.6 m
  for (const x of [-1.9, 1.9]) b.wood(0.14, 1.6, 0.14, x, 0.6, 0, GREYWOOD); for (let i = 0; i < 4; i++) b.wood(3.6, 0.1, 0.03, 0, 0.3 + i * 0.27, 0.05, OLD); b.wood(3.7, 0.1, 0.028, 0, 0.7, 0.08, OLD, { rz: 0.22, ghost: 1 });
}, { fixed: 1, hp: 30, mass: 40, sound: 'wood', r: 1.9 });
item('puomi', b => { // lift barrier
  b.bar(0.06, 1.1, -2.2, 0.45, 0, STEEL).hit(0.14, 1.1, 0.14, -2.2, 0.45, 0); for (let i = 0; i < 9; i++) b.smooth(0.5, 0.09, 0.05, -2 + i * 0.5, 0.98, 0, i % 2 ? 0xc4161c : 0xf0c400); b.hit(4.6, 0.1, 0.06, 0, 0.98, 0, { br: 'wood', as: 'maali', c: 0xf0c400 });
}, { fixed: 1, hp: 30, mass: 25, sound: 'metal', r: 2.2 });

/* ---------- farm and forest ---------- */
item('paali', (b, tone) => { // round bale in plastic, axis along x
  const c = +tone ? [0.75, 0.77, 0.74] : [0.88, 0.89, 0.88]; b.s.cyl(0.62, 1.2, 20, 0, 0, 0, L.SILEA, c, { m: mat(0, 0.6, 0, 0, 0, PI / 2) }); for (const k of [-1, 1]) b.s.cyl(0.55, 0.06, 20, 0, 0, 0, L.SILEA, c.map(v => v * 0.92), { m: mat(k * 0.62, 0.6, 0, 0, 0, PI / 2), r2: 0.42 });
  b.solid(mat(0, 0.6, 0, 0, 0, PI / 2), [0.62, 0.6, 0.62], { shape: 'cyl', br: 'gone' });
}, { hp: 5000, mass: 420, sound: 'soft', fr: 0.9 });
const log = i => shape('tukki' + i, s => s.cyl(0.13 + i * 0.022, 3.6, 10, 0, 0, 0, L.KUORI, [1, 1, 1], { m: mat(0, 0, 0, 0, 0, PI / 2), r2: 0.12 + i * 0.02, endLayer: L.POLLI, endCol: [1, 1, 1] }));
item('tukkipino', (b, rows, seed) => { // logs along x
  rows = +rows; const q = rng(+seed + 3), n = 11; for (const x of [-1.2, 1.2]) b.wood(0.16, 0.14, n * 0.34, x, 0.05, 0, GREYWOOD);
  for (let r = 0; r < rows; r++) for (let i = 0; i < n - r; i++) { const k = Math.floor(q() * 3), g = log(k), y = 0.28 + r * 0.29, z = (i - (n - r - 1) / 2) * 0.335; if (i % 2 === r % 2 && q() < 0.8) b.whole(g, [1.8, 0.14, 0.14], (q() - 0.5) * 0.25, y, z, { rx: q() * 6 }); else b.s.add(g, mat((q() - 0.5) * 0.25, y, z, q() * 6)); }
}, { fixed: 1, hp: 400, mass: 900, sound: 'wood', chip: 0x6b4a35, r: 2.4 });
const chop = shape('halko', s => s.cyl(0.075, 0.4, 7, 0, 0, 0, L.KUORI, [1.2, 1.15, 1.1], { m: mat(0, 0, 0, PI / 2), endLayer: L.POLLI, endCol: [1, 1, 1] }));
item('halot', b => { // firewood under a small roof
  const w = 2.2; for (const x of [-w / 2, w / 2]) for (const z of [-0.25, 0.25]) b.wood(0.07, z < 0 ? 1.45 : 1.6, 0.07, x, 0.7, z, GREYWOOD); b.smooth(w + 0.3, 0.04, 0.85, 0, 1.52, 0, 0x5d3a2c, { la: L.PELTI, rx: -0.2 }); b.hit(w + 0.3, 0.05, 0.85, 0, 1.52, 0, { rx: -0.2, br: 'wood', as: 'lasite', c: 0x5d3a2c });
  for (let r = 0; r < 8; r++) for (let i = 0; i < 14; i++) { const x = (i - 6.5) * 0.152 + (r % 2) * 0.05, y = 0.16 + r * 0.14; if ((i + r * 3) % 9 === 0) b.whole(chop, [0.07, 0.07, 0.2], x, y, 0, { rz: i }); else b.s.add(chop, mat(x, y, 0, 0, 0, i * 2 + r)); }
}, { fixed: 1, hp: 60, mass: 220, sound: 'wood', r: 1.3 });
