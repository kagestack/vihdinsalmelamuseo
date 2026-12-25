// What stands in people's yards and on the shore: cars, swings, laundry, bushes, boats and jetties
import { mat, frag, W } from './world.js';
import { rng } from './geo.js';
import { cards } from './trees.js';
import { L, shape, rgb } from './kyla-aine.js';
import { item, bush, fly, V, PI, GREYWOOD, OLD, WHITE, STEEL, IRON } from './kyla-tavarat.js';
import * as THREE from 'three';

/* ---------- cars ---------- */
const PAINT = [0xd9d9d6, 0x2b2d31, 0x7d8388, 0x7c1c1c, 0x1f3a5f, 0x33503d, 0xb8b2a0, 0x4b5157];
const GLASS = [0.012, 0.014, 0.016], BLACK = [0.02, 0.02, 0.022];
/** Skin between cross-sections [z, y0, y1, half width, top half width]. */
function loft(s, st, c) {
  const ring = ([z, y0, y1, w, t]) => { const ym = y0 + (y1 - y0) * 0.6; return [[-w * 0.94, y0, z], [-w, ym, z], [-(t ?? w * 0.95), y1, z], [t ?? w * 0.95, y1, z], [w, ym, z], [w * 0.94, y0, z]]; };
  const uv = [[0, 0], [0.5, 0], [0.5, 0.5], [0, 0.5]];
  for (let i = 0; i + 1 < st.length; i++) { const a = ring(st[i]), b = ring(st[i + 1]); for (let k = 0; k < 5; k++) s.quad(a[k], b[k], b[k + 1], a[k + 1], L.SILEA, c, uv); }
  const a = ring(st[0]), b = ring(st[st.length - 1]);
  for (const [r, f] of [[a, 1], [b, -1]]) for (const [i, j, k, l] of [[0, 1, 4, 5], [1, 2, 3, 4]]) f > 0 ? s.quad(r[l], r[k], r[j], r[i], L.SILEA, c, uv) : s.quad(r[i], r[j], r[k], r[l], L.SILEA, c, uv);
}
// cabin: windscreen foot, roof front, roof back, rear foot; body length front and back
const BODY = { sedan: [0.8, 0.1, -0.95, -1.55, 2.15, -2.2], farmari: [0.8, 0.1, -1.85, -2.15, 2.15, -2.25], hatti: [0.75, 0.05, -1.15, -1.75, 1.95, -1.85], paku: [1.45, 0.85, -2.3, -2.35, 2.2, -2.4] };
function carShape(s, type, paint) {
  const [a, b, c, d, f, r] = BODY[type], van = type === 'paku', c0 = rgb(paint), belt = van ? 1.05 : 0.86, top = van ? 1.95 : 1.4, w = 0.86, tw = van ? 0.76 : 0.63;
  loft(s, [[f, 0.27, belt - 0.24, 0.74], [f - 0.14, 0.2, belt - 0.13, 0.82], [a + 0.25, 0.18, belt - 0.03, w], [a, 0.18, belt, w], [d, 0.18, belt + 0.02, w], [r + 0.12, 0.2, belt, 0.83], [r, 0.3, belt - 0.08, 0.77]].filter((e, i, l) => !i || e[0] < l[i - 1][0] - 0.01), c0);
  const bw = 0.79, P = [[a, belt - 0.01, bw], [b, top - 0.05, tw], [c, top - 0.05, tw], [d, belt + 0.01, bw]], q = (i, k) => [P[i][2] * k, P[i][1], P[i][0]], uv = [[0, 0], [1, 0], [1, 1], [0, 1]];
  s.quad(q(0, -1), q(0, 1), q(1, 1), q(1, -1), L.LASI, GLASS, uv); s.quad(q(3, 1), q(3, -1), q(2, -1), q(2, 1), van ? L.SILEA : L.LASI, van ? c0 : GLASS, uv);
  s.quad(q(3, -1), q(0, -1), q(1, -1), q(2, -1), L.LASI, GLASS, uv); s.quad(q(0, 1), q(3, 1), q(2, 1), q(1, 1), L.LASI, GLASS, uv);
  loft(s, [[b + 0.03, top - 0.06, top - 0.02, tw + 0.02, tw - 0.02], [b - 0.2, top - 0.07, top + 0.02, tw + 0.025, tw - 0.08], [c + 0.2, top - 0.07, top + 0.02, tw + 0.025, tw - 0.08], [c - 0.02, top - 0.06, top - 0.02, tw + 0.02, tw - 0.02]], c0);
  const bar = (i, t, j, u, k, th) => { // pillar from the belt to the roof
    const p = V(P[i][2] * k, P[i][1], P[i][0]).lerp(V(P[j][2] * k, P[j][1], P[j][0]), t), e = V(tw * k, top - 0.05, u), l = e.distanceTo(p), g = e.clone().sub(p).normalize();
    s.box(0.03, l, th, 0, 0, 0, L.SILEA, c0, { own: 1, m: new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), g)).setPosition(p.lerp(e, 0.5)) });
  };
  for (const k of [-1, 1]) {
    bar(0, 0, 1, b, k, 0.06); bar(3, 0, 2, c, k, van ? 0.1 : 0.12); bar(0, 0.46, 3, (b + c) / 2 + 0.02, k, 0.07); if (type === 'farmari') bar(0, 0.78, 3, c + 0.62, k, 0.07);
    if (van) s.box(0.02, top - belt - 0.05, 1.55, k * 0.785, (top + belt) / 2, d + 0.85, L.SILEA, c0, { own: 2, m: mat(0, 0, 0, 0, 0, 0) });
    for (const z of [a - 0.12, (a + d) / 2 + 0.05, d + 0.15]) s.box(0.004, belt - 0.32, 0.012, k * (w + 0.002), belt / 2 + 0.12, z, L.SILEA, BLACK, { own: 1 });
    s.box(0.012, 0.05, f - r - 0.5, k * (w + 0.002), 0.47, (f + r) / 2, L.SILEA, BLACK, { own: 2 });
    for (const z of [f - 0.78, r + 0.78]) {
      s.cyl(0.37, 0.02, 18, 0, 0, 0, L.SILEA, BLACK, { m: mat(k * (w - 0.004), 0.33, z, 0, 0, PI / 2) }); s.cyl(0.31, 0.2, 18, 0, 0, 0, L.SILEA, [0.028, 0.028, 0.03], { m: mat(k * (w - 0.08), 0.31, z, 0, 0, PI / 2) });
      s.cyl(0.19, 0.02, 14, 0, 0, 0, L.SILEA, [0.42, 0.43, 0.44], { m: mat(k * (w + 0.018), 0.31, z, 0, 0, PI / 2) }); s.cyl(0.07, 0.03, 8, 0, 0, 0, L.SILEA, [0.12, 0.12, 0.13], { m: mat(k * (w + 0.02), 0.31, z, 0, 0, PI / 2) });
    }
    s.box(0.34, 0.15, 0.05, k * 0.54, belt - 0.24, f - 0.03, L.LASI, [0.5, 0.52, 0.52], { own: 0 }); s.box(0.2, 0.2, 0.05, k * 0.66, belt - 0.2, r + 0.01, L.LASI, [0.28, 0.012, 0.01], { own: 0 });
    s.box(0.16, 0.11, 0.1, k * 0.9, belt + 0.08, a - 0.12, L.SILEA, c0, { own: 0 });
  }
  for (const [z, n] of [[f + 0.03, 1], [r - 0.02, -1]]) { s.box(1.56, 0.17, 0.12, 0, 0.39, z, L.SILEA, van || paint === 0x7c1c1c ? BLACK : c0.map(v => v * 0.85), { own: 0 }); s.box(0.46, 0.11, 0.01, 0, n > 0 ? 0.39 : belt - 0.3, z + n * 0.065, L.SILEA, [0.8, 0.8, 0.78], { own: 0 }); }
  s.box(0.8, 0.13, 0.03, 0, belt - 0.25, f + 0.005, L.SILEA, BLACK, { own: 0 });
}
item('auto', (b, type, n) => {
  const [, , , , f, r] = BODY[type], van = type === 'paku'; carShape(b.s, type, PAINT[+n % PAINT.length]);
  b.hit(1.7, van ? 0.95 : 0.72, f - r, 0, van ? 0.68 : 0.52, (f + r) / 2).hit(1.45, van ? 0.9 : 0.52, van ? 3 : 2, 0, van ? 1.5 : 1.14, van ? -0.6 : -0.4);
}, { hp: 1e5, mass: 1050, sound: 'metal', fr: 0.55, r: 2.3 });

const wheel = (s, r, w, x, y, z, rim = 0xd8d4c4) => { s.cyl(r, w, 18, 0, 0, 0, L.SILEA, [0.028, 0.028, 0.03], { m: mat(x, y, z, 0, 0, PI / 2) }); s.cyl(r * 0.55, w + 0.02, 14, 0, 0, 0, L.SILEA, rgb(rim), { m: mat(x, y, z, 0, 0, PI / 2) }); };
item('peravaunu', b => { // car trailer
  for (const k of [-1, 1]) { b.smooth(0.03, 0.36, 2.2, k * 0.62, 0.68, 0, 0xa8abab, { la: L.POIMU }); wheel(b.s, 0.28, 0.16, k * 0.76, 0.28, -0.1); b.smooth(0.2, 0.03, 0.72, k * 0.76, 0.6, -0.1, IRON); } for (const k of [-1, 1]) b.smooth(1.26, 0.36, 0.03, 0, 0.68, k * 1.1, 0xa8abab);
  b.smooth(1.24, 0.05, 2.2, 0, 0.5, 0, 0x8a7458, { la: L.PUU }); b.smooth(0.07, 0.07, 1.4, 0, 0.45, 1.6, STEEL); b.bar(0.03, 0.45, 0.1, 0.25, 2.15, IRON); b.hit(1.5, 0.75, 2.25, 0, 0.42, 0).hit(0.1, 0.4, 1.2, 0, 0.25, 1.7);
}, { hp: 3000, mass: 160, sound: 'metal', r: 1.5 });
item('traktori', (b, n) => {
  const c = [0x9c2318, 0x1d4f8a, 0x2c6b34, 0xb8860b][+n % 4], s = b.s;
  for (const k of [-1, 1]) { wheel(s, 0.8, 0.42, k * 0.82, 0.8, -0.95, 0xd8c9a0); wheel(s, 0.48, 0.28, k * 0.75, 0.48, 1.25, 0xd8c9a0); b.smooth(0.46, 0.05, 1.1, k * 0.82, 1.68, -0.95, c); b.smooth(0.05, 1.35, 0.06, k * 0.6, 2.05, -0.1, IRON); b.smooth(0.05, 1.3, 0.06, k * 0.6, 2.05, -1.45, IRON); b.smooth(0.12, 0.12, 0.05, k * 0.3, 1.12, 2.02, 0xe9e6d8); }
  b.smooth(0.62, 0.55, 1.75, 0, 1.2, 1.12, c); b.smooth(0.5, 0.35, 2.2, 0, 0.75, 0.6, IRON); b.smooth(0.56, 0.4, 0.02, 0, 1.2, 2.0, IRON); b.smooth(1.18, 0.5, 1.3, 0, 1.25, -0.75, c); s.box(1.2, 1.25, 1.34, 0, 2.05, -0.78, L.LASI, GLASS); b.smooth(1.36, 0.12, 1.6, 0, 2.74, -0.78, c); b.bar(0.035, 0.9, 0.24, 1.9, 0.9, IRON); b.bar(0.15, 0.16, 0.2, 1.52, -0.4, IRON);
  b.hit(2.0, 1.5, 1.6, 0, 0.8, -0.95).hit(1.2, 1.2, 1.6, 0, 2.1, -0.78).hit(1.6, 1.0, 1.7, 0, 0.8, 1.1);
}, { hp: 1e5, mass: 2600, sound: 'metal', r: 2.4 });

/* ---------- yard ---------- */
item('keinu', b => { // swing for two
  for (const k of [-1, 1]) for (const z of [-0.7, 0.7]) b.wood(0.08, 2.35, 0.08, k * 1.35, 1.05, z * 0.55, OLD, { rx: -z * 0.36 }); b.wood(2.9, 0.09, 0.09, 0, 2.2, 0, OLD);
  for (const x of [-0.6, 0.6]) { for (const k of [-1, 1]) b.smooth(0.012, 1.65, 0.012, x + k * 0.2, 1.36, 0, 0x55585a); b.whole(shape('keinulauta', s => s.box(0.46, 0.035, 0.2, 0, 0, 0, L.PUU, rgb(0xa14a2a), { own: 0 })), [0.23, 0.02, 0.1], x, 0.52, 0); }
}, { fixed: 1, hp: 28, mass: 45, r: 1.6 });
item('trampoliini', b => {
  const n = 16, r = 1.75, y = 0.78, s = b.s; for (let i = 0; i < n; i++) {
    const a = i / n * PI * 2, c = (i + 1) / n * PI * 2, p = (t, q, h) => [Math.cos(t) * q, h, Math.sin(t) * q];
    s.quad(p(c, 1.45, y + 0.02), p(a, 1.45, y + 0.02), p(a, 0, y + 0.02), p(a, 0, y + 0.02), L.SILEA, [0.02, 0.02, 0.022], [[0, 0], [1, 0], [1, 1], [0, 1]]); s.quad(p(a, 0, y - 0.02), p(a, 1.7, y - 0.02), p(c, 1.7, y - 0.02), p(c, 1.7, y - 0.02), L.SILEA, [0.02, 0.02, 0.022], [[0, 0], [1, 0], [1, 1], [0, 1]]);
    s.quad(p(c, r + 0.03, y), p(a, r + 0.03, y), p(a, 1.4, y + 0.045), p(c, 1.4, y + 0.045), L.SILEA, [0.02, 0.09, 0.3], [[0, 0], [1, 0], [1, 1], [0, 1]]); b.bar(0.022, 2 * r * Math.sin(PI / n) + 0.02, Math.cos((a + c) / 2) * r, y - 0.03, Math.sin((a + c) / 2) * r, STEEL, { rx: PI / 2, ry: -(a + c) / 2, seg: 6 });
    if (i % 4 === 0) for (const d of [-0.2, 0.2]) b.bar(0.022, 0.9, Math.cos(a + d) * r, 0.34, Math.sin(a + d) * r, STEEL, { seg: 6 });
  }
  b.hit(3.2, 0.12, 2.2, 0, y - 0.03, 0).hit(2.2, 0.12, 3.2, 0, y - 0.03, 0); for (const [x, z] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) b.hit(0.08, 0.8, 0.08, x * 1.22, 0.38, z * 1.22);
}, { hp: 40, mass: 60, sound: 'metal', r: 1.9, snap: (e, rec) => fly('trampoliini', rec, 0.7, [1.5, 0.08, 1.5], 1.5) });
item('pyykit', (b, seed) => { // laundry between two posts
  const q = rng(+seed * 5 + 1), C = [0xe9e6de, 0x9fb6c8, 0xd9c08a, 0xb9524a, 0xe9e6de, 0x51657a, 0xe4d6d2]; for (const k of [-1, 1]) { b.wood(0.09, 2.2, 0.09, k * 2.1, 0.9, 0, OLD); b.wood(0.07, 0.07, 1.1, k * 2.1, 1.9, 0, OLD); }
  for (const z of [-0.45, 0, 0.45]) { b.smooth(4.2, 0.008, 0.008, 0, 1.93, z, 0xc8c8c4); let x = -1.8; while (x < 1.4 && z) { const w = 0.35 + q() * 0.75, h = 0.5 + q() * 0.8, c = C[Math.floor(q() * 7)]; if (q() < 0.75) b.smooth(w, h, 0.012, x + w / 2, 1.93 - h / 2, z, c, { la: L.RAPPAUS, rx: (q() - 0.5) * 0.16 }); x += w + 0.08; } }
}, { fixed: 1, hp: 22, mass: 30, r: 2.2 });
item('puutarha', (b, n) => { // table with two benches
  const c = [0x6b4a30, WHITE, 0x4d6a58][+n % 3]; for (let i = 0; i < 5; i++) b.paint(1.7, 0.03, 0.14, 0, 0.72, (i - 2) * 0.15, c); for (const k of [-1, 1]) { for (const z of [0, 1]) b.paint(1.7, 0.035, 0.14, 0, 0.44, k * (0.68 + z * 0.15), c, { ghost: z }); for (const x of [-0.6, 0.6]) { b.paint(0.07, 0.82, 0.04, x, 0.35, k * 0.28, c, { rx: k * -0.5, ghost: 1 }); } } for (const x of [-0.6, 0.6]) b.paint(0.05, 0.06, 1.6, x, 0.4, 0, c);
}, { hp: 24, mass: 38, r: 1.15 });
item('grilli', b => { b.s.cyl(0.29, 0.2, 14, 0, 0.8, 0, L.SILEA, BLACK, { r2: 0.29 }); b.s.cyl(0.29, 0.16, 14, 0, 0.98, 0, L.SILEA, BLACK, { r2: 0.1 }); b.s.cyl(0.13, 0.12, 12, 0, 0.64, 0, L.SILEA, BLACK, { r2: 0.29 }); for (const [x, z] of [[0.2, 0.12], [-0.2, 0.12], [0, -0.22]]) b.bar(0.013, 0.8, x, 0.36, z, STEEL, { seg: 5 }); b.hit(0.5, 0.42, 0.5, 0, 0.85, 0).hit(0.4, 0.5, 0.4, 0, 0.3, 0); }, { hp: 2000, mass: 12, sound: 'metal', r: 0.4 });
item('lipputanko', (b, flag) => {
  b.bar(0.06, 8.6, 0, 4.1, 0, 0xf2f2ee, { r2: 0.03, seg: 10 }).hit(0.12, 8.4, 0.12, 0, 4.1, 0); b.s.cyl(0.06, 0.1, 10, 0, 8.45, 0, L.SILEA, [0.6, 0.42, 0.1]); b.smooth(0.3, 0.25, 0.3, 0, 0.02, 0, 0xa5a29b, { la: L.RAPPAUS });
  if (+flag) { const w = [0.75, 0.76, 0.75], bl = [0.02, 0.07, 0.28], y0 = 8.25, y1 = 5.1, seg = 8; for (const [a, c, col] of [[0, 0.3, w], [0.3, 0.7, bl], [0.7, 1, w]]) for (let i = 0; i < seg; i++) { const at = (t, u) => { const wd = 0.4 * (1 - t * 0.9); return [0.05 + wd * u * 0.9, y0 + (y1 - y0) * t - u * 0.12, 0.05 * Math.sin(t * 9) * (u + 0.2)]; }, t = i / seg, v = (i + 1) / seg, q = [at(v, a), at(v, c), at(t, c), at(t, a)]; b.s.quad(...q, L.RAPPAUS, col); b.s.quad(q[1], q[0], q[3], q[2], L.RAPPAUS, col); } }
}, { fixed: 1, hp: 70, mass: 45, sound: 'metal', r: 0.5, snap: (e, rec) => fly('lipputanko', rec, 4.2, [0.06, 4.1, 0.06], 0.6) });
item('koppi', b => { // dog house
  const c = 0x8c2f20; for (const k of [-1, 1]) { b.wood(0.03, 0.6, 0.95, k * 0.36, 0.34, 0, c, { la: L.PUNA, as: 'puna' }); b.wood(0.5, 0.03, 1.15, k * 0.21, 0.79, 0, 0x4a4a4e, { la: L.HUOPA, rz: -k * 0.55, as: 'puu' }); } b.wood(0.7, 0.6, 0.03, 0, 0.34, -0.46, c, { la: L.PUNA, as: 'puna' }); b.wood(0.7, 0.6, 0.03, 0, 0.34, 0.46, c, { la: L.PUNA, as: 'puna' }); for (const z of [-0.46, 0.46]) b.smooth(0.42, 0.42, 0.028, 0, 0.62, z, c, { rz: PI / 4, la: L.PUNA }); b.smooth(0.34, 0.42, 0.01, 0, 0.3, 0.478, 0x070707); for (const k of [-1, 1]) b.paint(0.05, 0.62, 0.05, k * 0.36, 0.34, 0.47, WHITE, { ghost: 1 });
}, { hp: 22, mass: 24, r: 0.65 });
item('jateastia', (b, n) => { const c = +n ? 0x3b4a3f : 0x3a3d40; b.smooth(0.55, 0.85, 0.6, 0, 0.52, 0, c); b.smooth(0.6, 0.06, 0.68, 0, 0.98, 0.01, +n ? 0x7a5a30 : 0x2d2f31, { rx: 0.06 }); for (const k of [-1, 1]) b.bar(0.1, 0.05, k * 0.27, 0.1, -0.27, IRON, { rz: PI / 2 }); b.hit(0.56, 0.96, 0.6, 0, 0.5, 0); }, { hp: 3000, mass: 16, sound: 'soft', r: 0.45 });
item('kasvihuone', b => { // small glasshouse
  const w = 2, d = 3, s = b.s, g = [0.1, 0.13, 0.11]; for (const k of [-1, 1]) { s.box(0.01, 1.4, d, k * w / 2, 0.75, 0, L.LASI, g); s.box(1.18, 0.01, d, k * 0.51, 1.7, 0, L.LASI, g, { m: mat(0, 0, 0) }); s.box(w, 1.4, 0.01, 0, 0.75, k * d / 2, L.LASI, g); for (let i = 0; i < 5; i++) b.smooth(0.03, 1.45, 0.03, k * w / 2, 0.72, -d / 2 + i * d / 4, 0xb9bfbd); b.smooth(0.03, 0.03, d, k * w / 2, 1.45, 0, 0xb9bfbd); }
  b.smooth(w + 0.1, 0.12, d + 0.1, 0, 0.04, 0, 0x8d8a84, { la: L.RAPPAUS }); for (const x of [-1, 1]) b.solid(mat(x * w / 2, 0.75, 0, 0, PI / 2), [d / 2, 0.7, 0.02], { br: 'glass', c: 0xffffff }); for (const z of [-1, 1]) b.solid(mat(0, 0.75, z * d / 2), [w / 2, 0.7, 0.02], { br: 'glass', c: 0xffffff }); b.solid(mat(0, 1.7, 0, PI / 2), [w / 2, d / 2, 0.03], { br: 'glass', c: 0xffffff });
}, { fixed: 1, hp: 20, mass: 60, sound: 'glass', r: 1.9 });
item('penkki', b => { for (let i = 0; i < 3; i++) b.wood(1.5, 0.04, 0.12, 0, 0.45, (i - 1) * 0.14, OLD); for (const y of [0.65, 0.82]) b.wood(1.5, 0.1, 0.03, 0, y, -0.24, OLD, { rx: -0.15 }); for (const x of [-0.6, 0.6]) { b.wood(0.07, 0.45, 0.4, x, 0.2, 0, GREYWOOD); b.wood(0.06, 0.5, 0.06, x, 0.65, -0.21, GREYWOOD, { rx: -0.15, ghost: 1 }); } }, { hp: 24, mass: 28, r: 0.8 });

/* ---------- things that grow ---------- */
const GREEN = [0.62, 0.8, 0.5];
const spray = (() => { let g; return () => { if (!g) { g = cards([{ m: new THREE.Matrix4(), w: 0.4, h: 0.45, n0: () => V(0, 0, 1), bend: 0.5 }], (x, y) => [x, y]); g.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(18).fill(0.8), 3)); } return g; }; })();
const leaves = (n, h) => (e, rec) => { const v = W.car?.b.linvel() || { x: 0, z: 0 }; for (let i = 0; i < n; i++) frag('kylaL', 'lehva', spray, mat(rec.x + (Math.random() - 0.5) * 1.2, rec.y + 0.3 + Math.random() * h, rec.z + (Math.random() - 0.5) * 1.2, Math.random() * 3, Math.random() * 6), undefined, [0.1, 0.12, 0.02], { vel: { x: v.x * 0.5 + Math.random() - 0.5, y: 1.5 + Math.random() * 2, z: v.z * 0.5 + Math.random() - 0.5 }, density: 60, spin: 6 }); };
item('omenapuu', (b, seed) => {
  const q = rng(+seed + 11), H = 3.1 + q() * 0.7; b.bar(0.1, 1.3, 0, 0.55, 0, 0xffffff, { la: L.KUORI, r2: 0.075 }).hit(0.2, 1.4, 0.2, 0, 0.6, 0, { br: 'wood', as: 'puu', c: 0x7a6450 });
  for (let i = 0; i < 5; i++) { const a = i * 1.26 + q(), l = 1.3 + q() * 0.5, m = mat(0, 1.1, 0, 0, a).multiply(mat(0, 0, 0, 0.75)).multiply(mat(0, l / 2, 0)); b.s.cyl(0.05, l, 6, 0, 0, 0, L.KUORI, [1, 1, 1], { m, r2: 0.02 }); }
  bush(b, 62, 3.3, 2.1, 3.3, 0, H - 1.05, 0, +seed + 5, GREEN, 0.75); for (let i = 0; i < 22; i++) { const a = q() * 6.28, r = 0.5 + q() * 1.1, y = H - 1.9 + q() * 1.4; b.s.cyl(0.038, 0.065, 6, Math.cos(a) * r, y, Math.sin(a) * r, L.SILEA, q() < 0.6 ? [0.42, 0.03, 0.02] : [0.45, 0.4, 0.06], { r2: 0.03 }); }
}, { fixed: 1, hp: 60, mass: 90, chip: 0x7a6450, r: 1.2, snap: leaves(16, 2.8) });
item('marjapensas', (b, seed) => { bush(b, 20, 1.5, 1.1, 1.3, 0, 0.6, 0, +seed + 9, GREEN, 0.55); const q = rng(+seed); for (let i = 0; i < 26; i++) b.s.box(0.022, 0.022, 0.022, (q() - 0.5) * 1.3, 0.25 + q() * 0.8, (q() - 0.5) * 1.1, L.SILEA, [0.35, 0.012, 0.015]); b.hit(0.8, 0.8, 0.8, 0, 0.45, 0); }, { fixed: 1, hp: 12, mass: 4, sound: 'soft', r: 0.75, snap: leaves(8, 0.9) });
item('pensasaita', (b, seed) => { b.s.box(2.05, 1.05, 0.5, 0, 0.52, 0, L.RAPPAUS, [0.012, 0.03, 0.006]); bush(b, 52, 2.1, 1.3, 0.75, 0, 0.62, 0, +seed + 21, [0.5, 0.72, 0.4], 0.42, true); b.hit(2, 1.1, 0.5, 0, 0.55, 0); }, { fixed: 1, hp: 26, mass: 20, sound: 'soft', r: 1, snap: leaves(14, 1.1) });
item('kukkapenkki', (b, seed) => { const q = rng(+seed + 2), C = [[0.7, 0.5, 0.05], [0.55, 0.05, 0.08], [0.5, 0.12, 0.4], [0.75, 0.74, 0.7]]; b.smooth(1.9, 0.12, 0.7, 0, 0.03, 0, 0x2f241a, { la: L.RAPPAUS }); bush(b, 16, 1.8, 0.35, 0.6, 0, 0.24, 0, +seed, GREEN, 0.3); for (let i = 0; i < 26; i++) { const c = C[Math.floor(q() * 4)], h = 0.28 + q() * 0.2; b.s.cyl(0.045, 0.03, 6, (q() - 0.5) * 1.7, h, (q() - 0.5) * 0.55, L.SILEA, c, { r2: 0.02 }); } b.hit(1.8, 0.3, 0.6, 0, 0.12, 0); }, { fixed: 1, hp: 10, mass: 8, sound: 'soft', r: 0.95, snap: leaves(6, 0.4) });

item('reunapaalu', b => { // edge post with a reflector
  b.smooth(0.11, 1.0, 0.035, 0, 0.45, 0, 0xe9e9e4); b.smooth(0.112, 0.2, 0.037, 0, 0.78, 0, 0x101010); b.smooth(0.045, 0.14, 0.039, 0, 0.78, 0, 0xd8c890); b.hit(0.12, 1, 0.05, 0, 0.45, 0);
}, { fixed: 1, hp: 6, mass: 2, sound: 'soft', r: 0.3, snap: (e, rec) => fly('reunapaalu', rec, 0.5, [0.05, 0.5, 0.02], 6) });

/* ---------- shore ---------- */
item('laituri', (b, last) => { // 2.4 m of jetty out along +z, deck at y = 0
  for (const k of [-1, 1]) { b.wood(0.1, 0.12, 2.4, k * 0.6, -0.1, 1.2, GREYWOOD, { ghost: 1 }); b.wood(0.13, 2.6, 0.13, k * 0.66, -1.1, 2.25, GREYWOOD); }
  for (let i = 0; i < 16; i++) b.wood(1.5, 0.032, 0.138, 0, 0, 0.075 + i * 0.15, i % 5 ? GREYWOOD : OLD, { ghost: 1 }); for (let i = 0; i < 4; i++) b.solid(mat(0, -0.02, 0.3 + i * 0.6), [0.75, 0.035, 0.3], { as: 'puu', c: GREYWOOD, own: 0 });
  if (+last) for (const k of [-1, 1]) { b.bar(0.02, 1.7, k * 0.2 + 0.4, -0.05, 2.46, STEEL, { seg: 6 }); for (let i = 0; i < 4 && k > 0; i++) b.smooth(0.4, 0.03, 0.06, 0.4, 0.4 - i * 0.3, 2.46, STEEL); }
}, { fixed: 1, hp: 60, mass: 120, r: 1.4 });
const HULL = [[2.05, 0.04, 0.62, 0.34], [1.6, 0.34, 0.53, 0.12], [0.8, 0.58, 0.46, 0.03], [-0.2, 0.64, 0.43, 0], [-1.2, 0.55, 0.45, 0.04], [-1.9, 0.4, 0.5, 0.14]]; // z, half width, gunwale, keel
const boat = c => shape('vene' + c, s => {
  const co = rgb(c), inn = rgb(0xb59a74), ring = ([z, w, g, k], t) => [[-w + t, g, z], [-w * 0.86 + t, k + (g - k) * 0.42, z], [-w * 0.42 + t / 2, k + 0.05 + t, z], [0, k + t, z], [w * 0.42 - t / 2, k + 0.05 + t, z], [w * 0.86 - t, k + (g - k) * 0.42, z], [w - t, g, z]], uv = [[0, 0], [1, 0], [1, 0.2], [0, 0.2]];
  for (let i = 0; i + 1 < HULL.length; i++) for (let k = 0; k < 6; k++) { const a = ring(HULL[i], 0), b = ring(HULL[i + 1], 0), e = ring(HULL[i], 0.02), f = ring(HULL[i + 1], 0.02); s.quad(a[k + 1], b[k + 1], b[k], a[k], L.MAALI, co, uv); s.quad(e[k], f[k], f[k + 1], e[k + 1], L.PUU, inn, uv); }
  const t = ring(HULL[5], 0); for (const [i, j, k, l] of [[0, 1, 5, 6], [1, 2, 4, 5], [2, 3, 4, 4]]) { s.quad(t[l], t[k], t[j], t[i], L.MAALI, co, uv); s.quad(t[i], t[j], t[k], t[l], L.PUU, inn, uv); }
  for (const [z, w] of [[1.1, 0.95], [0.1, 1.24], [-1.1, 1.08]]) s.box(w, 0.025, 0.22, 0, 0.32, z, L.PUU, inn, { own: 0 });
  for (let i = 0; i + 1 < HULL.length; i++) for (const k of [-1, 1]) { const [z0, w0, g0] = HULL[i], [z1, w1, g1] = HULL[i + 1], a = V(k * w0, g0, z0), b = V(k * w1, g1, z1), l = a.distanceTo(b); s.box(0.05, 0.035, l + 0.02, 0, 0, 0, L.PUU, inn, { own: 2, m: new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), b.clone().sub(a).normalize())).setPosition(a.lerp(b, 0.5)) }); }
  for (const k of [-1, 1]) { s.box(0.05, 0.03, 2.5, k * 0.25, 0.36, -0.2, L.PUU, inn, { own: 2 }); s.box(0.13, 0.02, 0.6, k * 0.25, 0.36, 1.2, L.PUU, inn, { own: 2 }); }
});
item('vene', (b, n, over) => { // rowing boat, or one lying keel up
  const c = [WHITE, 0x3f6a4d, 0x8a6a45, 0x2f5a80][+n % 4], g = boat(c); b.s.add(g, +over ? mat(0, 0.62, 0, 0, 0, PI) : mat(0, 0.02, 0)); b.solid(mat(0, 0.3, 0), [0.55, 0.26, 1.9], { as: 'maali', c, own: 2 });
}, { hp: 90, mass: 85, sound: 'wood', r: 1.5 });
