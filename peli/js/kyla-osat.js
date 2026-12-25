// Shapes of windows, doors and trim, and how a wall or a roof is drawn: whole for looking at, in pieces for breaking
import * as THREE from 'three';
import { shape, rgb, L } from './kyla-aine.js';
import { mat } from './world.js';
import { rng } from './geo.js';
export const PI = Math.PI, DARK = [0.012, 0.014, 0.016], CURTAIN = [0.34, 0.32, 0.28], INNER = [0.2, 0.17, 0.14];
export const I4 = new THREE.Matrix4(), T = 0.2; // wall thickness
export const scale = (x, y, z, w, h, d) => new THREE.Matrix4().set(w, 0, 0, x, 0, h, 0, y, 0, 0, d, z, 0, 0, 0, 1);
const col = new Map();
export const color = h => { let c = col.get(h); if (!c) col.set(h, c = new THREE.Color(h)); return c; };

/* ---------- unit shapes, scaled into place ---------- */
export const ubox = la => shape('b' + la, s => s.box(1, 1, 1, 0, 0, 0, la));
const E = 0.49; // side faces start just behind the surface, so overlapping neighbours never flicker along the seam
/** Wall piece: outer side +z in the wall's own surface, room side dark boards. */
export const uwall = la => shape('s' + la, s => {
  const h = 0.5; s.quad([-h, -h, h], [h, -h, h], [h, h, h], [-h, h, h], la); s.quad([h, -h, -h], [-h, -h, -h], [-h, h, -h], [h, h, -h], L.SISA, INNER);
  s.quad([h, -h, E], [h, -h, -E], [h, h, -E], [h, h, E], la); s.quad([-h, -h, -E], [-h, -h, E], [-h, h, E], [-h, h, -E], la);
  s.quad([-h, h, E], [h, h, E], [h, h, -E], [-h, h, -E], la); s.quad([-h, -h, -E], [h, -h, -E], [h, -h, E], [-h, -h, E], la);
});
/** Wedge rising towards +x (dir 1) or -x (dir -1): the top of a gable piece. */
export const uwedge = (la, dir) => shape('w' + la + dir, s => {
  const a = -0.5, b = 0.5, z = 0.5, hl = dir < 0 ? 1 : 0, hr = dir > 0 ? 1 : 0;
  s.quad([a, 0, z], [b, 0, z], [b, hr, z], [a, hl, z], la);
  s.quad([b, 0, -z], [a, 0, -z], [a, hl, -z], [b, hr, -z], L.SISA, INNER);
  s.quad([a, hl, E], [b, hr, E], [b, hr, -E], [a, hl, -E], la);
  if (dir > 0) s.quad([b, 0, E], [b, 0, -E], [b, 1, -E], [b, 1, E], la); else s.quad([a, 0, -E], [a, 0, E], [a, 1, E], [a, 1, -E], la);
});
const uroof = (la, c, under) => shape(`k${la}:${c}:${under}`, s => {
  const h = 0.5, a = rgb(c); s.quad([-h, h, h], [h, h, h], [h, h, -h], [-h, h, -h], la, a); s.quad([-h, -h, -h], [h, -h, -h], [h, -h, h], [-h, -h, h], L.PANEELI, rgb(under));
  s.quad([-h, -E, h], [h, -E, h], [h, E, h], [-h, E, h], la, a); s.quad([h, -E, -h], [-h, -E, -h], [-h, E, -h], [h, E, -h], la, a);
  s.quad([h, -E, h], [h, -E, -h], [h, E, -h], [h, E, h], la, a); s.quad([-h, -E, -h], [-h, -E, h], [-h, E, h], [-h, E, -h], la, a);
});
const ugutter = shape('kouru', s => {
  const n = 6, r = 0.065; for (let i = 0; i < n; i++) {
    const a = PI + i / n * PI, b = PI + (i + 1) / n * PI, p = (t, x, q) => [x, Math.sin(t) * q, Math.cos(t) * q];
    s.quad(p(a, -0.5, r), p(b, -0.5, r), p(b, 0.5, r), p(a, 0.5, r), L.SILEA); s.quad(p(a, 0.5, r - 0.01), p(b, 0.5, r - 0.01), p(b, -0.5, r - 0.01), p(a, -0.5, r - 0.01), L.SILEA);
  }
});
export const upipe = shape('putki', s => s.cyl(0.045, 1, 8, 0, 0, 0, L.SILEA));

/* ---------- windows: outer wall surface at z = 0, opening w x h centred ---------- */
const bar = (s, w, h, d, x, y, z, c) => s.box(w, h, d, x, y, z, L.MAALI, c);
/** kind: vanha (old, six panes), T, sivu (seventies, narrow sash at the side), puoli, iso; brick: no boards round it */
export function windowShape(kind, w, h, brick) {
  return shape(`i${kind}${w}_${h}${brick ? 't' : ''}`, s => {
    const cw = kind === 'vanha' || kind === 'T' ? 0.11 : 0.09, W2 = w / 2, H2 = h / 2, white = [1, 1, 1], f = 0.055, z = -0.05;
    if (!brick) {
      for (const k of [-1, 1]) bar(s, cw, h + 0.04, 0.03, k * (W2 + cw / 2 - 0.02), 0, 0.015);
      bar(s, w + cw * 2 + 0.02, cw, 0.034, 0, H2 + cw / 2 - 0.02, 0.017); bar(s, w + cw * 2 - 0.04, cw * 0.9, 0.03, 0, -H2 - cw / 2 + 0.02, 0.015);
      if (kind === 'vanha') s.box(w + cw * 2 + 0.12, 0.03, 0.1, 0, H2 + cw + 0.0, 0.045, L.MAALI);
    }
    const sill = brick ? [0.35, 0.33, 0.3] : [0.8, 0.8, 0.78]; // sheet below the opening
    s.quad([-W2 - 0.03, -H2 - 0.035, 0.075], [W2 + 0.03, -H2 - 0.035, 0.075], [W2 + 0.03, -H2 + 0.012, -0.06], [-W2 - 0.03, -H2 + 0.012, -0.06], L.SILEA, sill);
    s.quad([-W2 - 0.03, -H2 - 0.06, 0.075], [W2 + 0.03, -H2 - 0.06, 0.075], [W2 + 0.03, -H2 - 0.035, 0.075], [-W2 - 0.03, -H2 - 0.035, 0.075], L.SILEA, sill);
    const deep = 0.12, rc = brick ? [0.75, 0.72, 0.68] : white; // sides of the opening
    s.quad([-W2, -H2, 0], [-W2, -H2, -deep], [-W2, H2, -deep], [-W2, H2, 0], L.MAALI, rc); s.quad([W2, -H2, -deep], [W2, -H2, 0], [W2, H2, 0], [W2, H2, -deep], L.MAALI, rc);
    s.quad([-W2, H2, 0], [-W2, H2, -deep], [W2, H2, -deep], [W2, H2, 0], L.MAALI, rc);
    for (const k of [-1, 1]) { bar(s, f, h, 0.05, k * (W2 - f / 2), 0, z); bar(s, w - f * 2, f, 0.05, 0, k * (H2 - f / 2), z); }
    const m = 0.03, zz = z + 0.004;
    if (kind === 'vanha') { bar(s, 0.06, h - f * 2, 0.045, 0, 0, zz); for (const y of [h / 6, -h / 6]) bar(s, w - f * 2, m, 0.035, 0, y, zz); }
    else if (kind === 'T') { const t = h * 0.2; bar(s, w - f * 2, 0.055, 0.045, 0, t, zz); bar(s, 0.055, h / 2 + t - f, 0.045, 0, (t - h / 2 + f) / 2, zz); }
    else if (kind === 'sivu') bar(s, 0.075, h - f * 2, 0.05, w * 0.24, 0, zz);
    else if (kind === 'puoli') bar(s, 0.065, h - f * 2, 0.05, 0, 0, zz);
    else if (kind === 'ruutu') { bar(s, 0.05, h - f * 2, 0.045, 0, 0, zz); bar(s, w - f * 2, 0.028, 0.03, 0, h * 0.12, zz); }
  });
}
/** Glass with curtains or a blind drawn on the same sheet, so the dark room starts right behind it. */
export function glassShape(w, h, v) {
  return shape(`g${w}_${h}_${v}`, s => {
    const W2 = w / 2 - 0.03, H2 = h / 2 - 0.03, q = (x0, y0, x1, y1, c, z = 0) => s.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], L.LASI, c);
    q(-W2, -H2, W2, H2, DARK);
    s.quad([W2, -H2, -0.004], [-W2, -H2, -0.004], [-W2, H2, -0.004], [W2, H2, -0.004], L.LASI, DARK);
    const fold = (x0, x1) => { const n = Math.max(3, Math.round((x1 - x0) / 0.05)); for (let i = 0; i < n; i++) { const k = 0.7 + 0.3 * ((i * 7) % 3) / 2; q(x0 + (x1 - x0) * i / n, -H2, x0 + (x1 - x0) * (i + 1) / n, H2, CURTAIN.map(c => c * k), 0.002); } };
    if (v === 1 || v === 3) { fold(-W2, -W2 + w * 0.17); fold(W2 - w * 0.17, W2); }
    if (v === 2) q(-W2, H2 - h * 0.42, W2, H2, [0.3, 0.3, 0.29], 0.002);
    if (v === 3) q(-W2, H2 - 0.16, W2, H2, [0.36, 0.33, 0.27], 0.003);
    if (v === 4) for (const x of [-0.5, 0.05, 0.42]) { const p = x * W2; q(p - 0.06, -H2, p + 0.06, -H2 + 0.12, [0.2, 0.07, 0.04], 0.002); q(p - 0.1, -H2 + 0.12, p + 0.1, -H2 + 0.3, [0.02, 0.06, 0.015], 0.002); }
  });
}

/* ---------- doors: opening w x h, sill at y = 0 ---------- */
export const doorFrame = (w, h, brick) => shape(`kr${w}_${h}${brick ? 't' : ''}`, s => {
  const cw = 0.1;
  for (const k of [-1, 1]) { if (!brick) bar(s, cw, h + 0.02, 0.03, k * (w / 2 + cw / 2 - 0.02), h / 2, 0.015); bar(s, 0.05, h, 0.12, k * (w / 2 - 0.025), h / 2, -0.06); }
  if (!brick) bar(s, w + cw * 2 - 0.04, cw, 0.034, 0, h + cw / 2 - 0.02, 0.017);
  bar(s, w - 0.1, 0.05, 0.12, 0, h - 0.025, -0.06); s.box(w, 0.03, 0.16, 0, 0.012, -0.05, L.PUU, [0.4, 0.33, 0.27]);
});
const PLANK = [1, 1, 1], r2 = x => Math.round(x * 100) / 100;
/** Door leaf centred; the grain of its boards is its own so it can swing. */
export const doorLeaf = (kind, w, h) => shape(`o${kind}${w}_${h}`, s => {
  const W2 = w / 2, H2 = h / 2, own = (x0, y0, x1, y1, z, la, c) => s.quad([x0, y0, z], [x1, y0, z], [x1, y1, z], [x0, y1, z], la, c, [[x0, -y0], [x1, -y0], [x1, -y1], [x0, -y1]]);
  const back = (la, c) => s.quad([W2, -H2, -0.025], [-W2, -H2, -0.025], [-W2, H2, -0.025], [W2, H2, -0.025], la, c, [[W2, H2], [-W2, H2], [-W2, -H2], [W2, -H2]]);
  if (kind === 'nosto') { // garage door
    const n = 4; for (let i = 0; i < n; i++) { const a = -H2 + h * i / n, b = -H2 + h * (i + 1) / n; s.box(w, h / n - 0.02, 0.04, 0, (a + b) / 2, 0, L.SILEA, PLANK, { own: 0 }); for (let k = 0; k < Math.round(w / 0.62); k++) s.box(w / Math.round(w / 0.62) - 0.12, h / n - 0.16, 0.012, -W2 + w / Math.round(w / 0.62) * (k + 0.5), (a + b) / 2, 0.024, L.SILEA, [0.93, 0.93, 0.93], { own: 0, skip: 'nz' }); }
    s.box(0.12, 0.03, 0.04, 0, -H2 + 0.35, 0.04, L.SILEA, [0.05, 0.05, 0.05], { own: 0 }); return;
  }
  const barn = kind === 'pari' || kind === 'lauta';
  s.box(w, h, 0.05, 0, 0, 0, barn ? L.PUNA : L.MAALI, PLANK, { own: 1, skip: 'pz nz' });
  if (kind === 'pari') own(-W2, -H2, W2, H2, 0.025, L.PUNA, PLANK); else if (kind === 'lauta') own(-W2, -H2, W2, H2, 0.025, L.RIMA, PLANK); else own(-W2, -H2, W2, H2, 0.025, L.MAALI, PLANK);
  back(barn ? L.PUNA : L.MAALI, PLANK);
  if (kind === 'pari') {
    const n = w > 1.8 ? 2 : 1, lw = w / n;
    for (let i = 0; i < n; i++) {
      const x = -W2 + lw * (i + 0.5), a = Math.atan2(h - 0.5, lw - 0.2), l = Math.hypot(h - 0.5, lw - 0.2) - 0.12, k = i ? -1 : 1;
      for (const y of [-H2 + 0.25, 0, H2 - 0.25]) s.box(lw - 0.08, 0.13, 0.03, x, y, 0.04, L.MAALI, PLANK, { own: 0 });
      s.box(l, 0.12, 0.028, 0, 0, 0, L.MAALI, PLANK, { own: 0, m: mat(x, 0, 0.04, 0, 0, k * a) });
    }
    if (n > 1) s.box(0.02, h, 0.012, 0, 0, 0.028, L.MAALI, [0.05, 0.05, 0.05], { own: 1 });
    s.box(0.04, 0.2, 0.05, n > 1 ? 0.09 : W2 - 0.12, 0, 0.06, L.SILEA, [0.04, 0.04, 0.04], { own: 1 });
    return;
  }
  if (kind === 'umpi') for (const y of [-0.62, -0.05, 0.55]) s.box(w - 0.3, 0.42, 0.014, 0, y * 0.95, 0.03, L.MAALI, [0.94, 0.94, 0.94], { own: 1, skip: 'nz' });
  if (kind === 'lasi') { const y = 0.42; s.box(w - 0.34, 0.86, 0.02, 0, y, 0.026, L.MAALI, [0.9, 0.9, 0.9], { own: 1, skip: 'nz' }); own(-W2 + 0.22, y - 0.38, W2 - 0.22, y + 0.38, 0.038, L.LASI, DARK); s.box(w - 0.34, 0.5, 0.014, 0, -0.62, 0.03, L.MAALI, [0.94, 0.94, 0.94], { own: 1, skip: 'nz' }); }
  if (kind === 'raita') { own(W2 - 0.34, -H2 + 0.2, W2 - 0.2, H2 - 0.2, 0.027, L.LASI, DARK); for (let i = 0; i < 6; i++) s.box(w - 0.5, 0.012, 0.01, -0.12, -0.8 + i * 0.32, 0.028, L.MAALI, [0.6, 0.6, 0.6], { own: 0, skip: 'nz' }); }
  for (const z of [0.055, -0.055]) s.box(0.12, 0.022, 0.022, W2 - 0.12, -0.02, z, L.SILEA, [0.35, 0.34, 0.32], { own: 0 }); s.box(0.03, 0.14, 0.07, W2 - 0.08, -0.03, 0, L.SILEA, [0.35, 0.34, 0.32], { own: 1 });
});

/* ---------- small things on houses ---------- */
export const chimneyShape = (w, h, brick) => shape(`p${w}_${h}_${brick}`, s => {
  s.box(w, h, w, 0, h / 2, 0, brick ? L.TIILI : L.RAPPAUS); s.box(w + 0.1, 0.07, w + 0.1, 0, h - 0.12, 0, L.RAPPAUS, [0.7, 0.68, 0.65]);
  s.box(w + 0.16, 0.025, w + 0.16, 0, h + 0.16, 0, L.SILEA, [0.09, 0.09, 0.09]); for (const x of [-1, 1]) for (const z of [-1, 1]) s.box(0.025, 0.2, 0.025, x * (w / 2 - 0.03), h + 0.06, z * (w / 2 - 0.03), L.SILEA, [0.09, 0.09, 0.09]);
});
export const antenna = shape('antenni', s => {
  const c = [0.45, 0.46, 0.47]; s.cyl(0.02, 2.6, 6, 0, 1.3, 0, L.SILEA, c); s.box(1.3, 0.018, 0.018, 0, 2.5, 0, L.SILEA, c);
  for (let i = 0; i < 9; i++) s.box(0.01, 0.01, 0.62 - i * 0.03, -0.6 + i * 0.14, 2.52, 0, L.SILEA, c); s.box(0.03, 0.5, 0.45, -0.66, 2.5, 0, L.SILEA, c); s.box(0.6, 0.015, 0.015, 0.1, 2.0, 0, L.SILEA, c); for (let i = 0; i < 4; i++) s.box(0.01, 0.01, 0.9, -0.15 + i * 0.17, 2.02, 0, L.SILEA, c);
});
export const ladder = n => shape('tikas' + n, s => { // lies on a slope: length along z, n rungs of 0.35 m
  const c = [0.5, 0.5, 0.5], l = n * 0.35; for (const k of [-1, 1]) s.box(0.04, 0.05, l, k * 0.2, 0.06, 0, L.PUU, c); for (let i = 0; i < n; i++) s.box(0.4, 0.035, 0.04, 0, 0.09, -l / 2 + (i + 0.5) * 0.35, L.PUU, c);
});
export const heatPump = shape('ilp', s => {
  const c = [0.86, 0.86, 0.84]; s.box(0.8, 0.56, 0.28, 0, 0, 0.2, L.SILEA, c); s.cyl(0.21, 0.02, 18, 0, 0, 0, L.SILEA, [0.16, 0.16, 0.17], { m: mat(-0.12, 0, 0.345, PI / 2) });
  for (let i = 0; i < 7; i++) s.box(0.44, 0.008, 0.01, -0.12, -0.18 + i * 0.06, 0.36, L.SILEA, c); for (const k of [-1, 1]) s.box(0.03, 0.05, 0.36, k * 0.3, -0.3, 0.16, L.SILEA, [0.5, 0.5, 0.5]); s.box(0.07, 1.1, 0.06, 0.5, 0.6, 0.03, L.SILEA, c);
});
export const lamp = shape('ulkovalo', s => { s.box(0.1, 0.14, 0.03, 0, 0, 0.015, L.SILEA, [0.04, 0.04, 0.04]); s.box(0.12, 0.2, 0.12, 0, -0.03, 0.1, L.SILEA, [0.75, 0.72, 0.62]); s.box(0.15, 0.03, 0.15, 0, 0.08, 0.1, L.SILEA, [0.04, 0.04, 0.04]); });

/* ---------- walls ---------- */
const between = (x, a, b) => x > a - 1e-3 && x < b + 1e-3;
/** wall: {m, xs: column edges, ys: row edges, holes: [{c0, c1, r0, r1}], skin: {l, c}}.
    each(x0, x1, y0, y1) for solid parts (joined along a row when merge), hole(h, x0, x1, y0, y1) for openings */
export function eachPart(wall, merge, solid, hole) {
  const { xs, ys, holes } = wall, n = xs.length - 1, rows = ys.length - 1;
  for (let r = 0; r < rows; r++) {
    let from = -1;
    for (let c = 0; c <= n; c++) {
      const open = c < n && holes.some(h => c >= h.c0 && c < h.c1 && r >= h.r0 && r < h.r1), stop = c === n || open;
      if (stop) { if (from >= 0) { solid(xs[from], xs[c], ys[r], ys[r + 1]); from = -1; } } else if (from < 0) from = c;
      if (!merge && from >= 0) { solid(xs[c], xs[c + 1], ys[r], ys[r + 1]); from = -1; }
    }
  }
  for (const h of holes) hole(h, xs[h.c0], xs[h.c1], ys[h.r0], ys[h.r1]);
}
/** Gable: {m, w, y0, top(x), n, hole: {x0, x1, y0, y1}}. each(x0, x1, y0, yl, yr) with x from -w/2 */
export function eachGable(g, piece, hole) {
  const xs = []; for (let i = 0; i <= g.n; i++) xs.push(-g.w / 2 + g.w * i / g.n);
  for (let i = 0; i < g.n; i++) {
    const a = xs[i], b = xs[i + 1], ya = g.y0 + g.top(a), yb = g.y0 + g.top(b), h = g.hole;
    if (h && between(a, h.x0, h.x1) && between(b, h.x0, h.x1)) { if (h.y0 > g.y0 + 0.01) piece(a, b, g.y0, h.y0, h.y0); piece(a, b, h.y1, ya, yb); } else piece(a, b, g.y0, ya, yb);
  }
  if (g.hole) hole(g.hole, g.hole.x0, g.hole.x1, g.hole.y0, g.hole.y1);
}

/* ---------- drawing into one mesh ---------- */
const at = new THREE.Matrix4(), V = new THREE.Vector3();
const pt = (m, x, y, z) => { V.set(x, y, z).applyMatrix4(m); return [V.x, V.y, V.z]; };
const face = (s, m, x0, x1, y0, y1l, y1r, z, la, c) => s.quad(pt(m, x0, y0, z), pt(m, x1, y0, z), pt(m, x1, y1r, z), pt(m, x0, y1l, z), la, c);
/** Lower edge of an opening in its cell: doors stand on the floor, windows hang from the top. */
export const foot = (h, y0, y1) => h.door ? y0 : y1 - h.h;
/** far: flat windows, no small things */
export function drawWall(s, w, far) {
  const c = rgb(w.skin.c), fill = (x0, x1, y0, y1) => { if (x1 - x0 > 0.01 && y1 - y0 > 0.01) face(s, w.m, x0, x1, y0, y1, y1, 0, w.skin.l, c); };
  if (far) { fill(w.xs[0], w.xs[w.xs.length - 1], w.ys[0], w.ys[w.ys.length - 1]); for (const h of w.holes) drawHole(s, w.m, h, w.xs[h.c0], w.xs[h.c1], w.ys[h.r0], w.ys[h.r1], true); return; }
  eachPart(w, true, fill, (h, x0, x1, y0, y1) => {
    const x = (x0 + x1) / 2, b = foot(h, y0, y1); fill(x0, x - h.w / 2, y0, y1); fill(x + h.w / 2, x1, y0, y1);
    fill(x - h.w / 2, x + h.w / 2, y0, b); fill(x - h.w / 2, x + h.w / 2, b + h.h, y1); drawHole(s, w.m, h, x0, x1, y0, y1);
  });
}
export function drawGable(s, g, far) {
  const c = rgb(g.skin.c);
  if (far) { face(s, g.m, -g.w / 2, 0, g.y0, g.y0 + g.top(-g.w / 2), g.y0 + g.top(0), 0, g.skin.l, c); face(s, g.m, 0, g.w / 2, g.y0, g.y0 + g.top(0), g.y0 + g.top(g.w / 2), 0, g.skin.l, c); if (g.hole) drawHole(s, g.m, g.hole, g.hole.x0, g.hole.x1, g.hole.y0, g.hole.y1, true); return; }
  eachGable(g, (a, b, y0, ya, yb) => face(s, g.m, a, b, y0, ya, yb, 0, g.skin.l, c), (h, x0, x1, y0, y1) => {
    const x = (x0 + x1) / 2; for (const [p, q] of [[x0, x - h.w / 2], [x + h.w / 2, x1]]) if (q - p > 0.01) face(s, g.m, p, q, y0, y1, y1, 0, g.skin.l, c);
    if (y1 - h.h - y0 > 0.01) face(s, g.m, x - h.w / 2, x + h.w / 2, y0, y1 - h.h, y1 - h.h, 0, g.skin.l, c); drawHole(s, g.m, h, x0, x1, y0, y1);
  });
}
function drawHole(s, m, h, x0, x1, y0, y1, far) {
  const x = (x0 + x1) / 2, trim = h.trim;
  if (far) {
    const t = rgb(trim), W2 = h.w / 2, k = h.brick ? 0 : 0.1, yb = foot(h, y0, y1); y1 = yb + h.h;
    face(s, m, x - W2 - k, x + W2 + k, yb - (h.door ? 0 : k), y1 + k, y1 + k, 0.03, L.MAALI, t);
    if (h.door) return face(s, m, x - W2 + 0.03, x + W2 - 0.03, yb, y1 - 0.03, y1 - 0.03, 0.05, h.door === 'pari' ? L.PUNA : L.MAALI, rgb(h.color));
    const mid = h.kind === 'iso' ? 0 : 0.03; for (const [a, b] of mid ? [[x - W2 + 0.05, x - mid], [x + mid, x + W2 - 0.05]] : [[x - W2 + 0.05, x + W2 - 0.05]]) face(s, m, a, b, yb + 0.05, y1 - 0.05, y1 - 0.05, 0.05, L.LASI, DARK);
    return;
  }
  for (const p of holeParts(h, x, y0, y1)) s.add(p.g, at.multiplyMatrices(m, p.m), p.c);
}
/** The parts filling an opening, in the wall's frame. The glass is last, or the door leaf. */
export function holeParts(h, x, y0, y1) {
  if (h.door) return [{ g: doorFrame(h.w, h.h, h.brick), m: mat(x, y0, 0), c: color(h.trim) }, { g: doorLeaf(h.door, r2(h.w - 0.1), r2(h.h - 0.06)), m: mat(x, y0 + h.h / 2 - 0.02, -0.06), c: color(h.color) }];
  const y = y1 - h.h / 2; return [{ g: windowShape(h.kind, h.w, h.h, h.brick), m: mat(x, y, 0), c: color(h.trim) }, { g: glassShape(h.w, h.h, h.v), m: mat(x, y, -0.062), c: color(0xffffff) }];
}

/* ---------- roofs: ridge along local x at z = 0, slope falls to +z of its own frame ---------- */
/** roof: {m, x0, x1, s: half span, y: wall top, p: slope, o: overhang, l, c, under, trim, gutter, t} */
export function slope(r, side) {
  const a = Math.atan(r.p), run = r.s + r.o, len = run / Math.cos(a), t = r.t ?? 0.12;
  // frame whose z runs down the slope from the ridge and whose y = 0 is the underside
  const m = new THREE.Matrix4().multiplyMatrices(r.m, mat(0, r.y + r.s * r.p, 0, 0, side > 0 ? 0 : PI)).multiply(mat(0, 0, 0, a));
  const ends = r.ends ?? [true, true];
  return { m, len, t, z0: r.mono ? -(r.back ?? 0.3) : -t * r.p, x0: side > 0 ? r.x0 : -r.x1, x1: side > 0 ? r.x1 : -r.x0, ends: side > 0 ? ends : [ends[1], ends[0]] };
}
/** Trim along the edges of a stretch of roof: end boards, eave board and gutter, ridge cover. */
export function roofTrim(r, sl, x0, x1, z0, z1) {
  const out = [], W = x1 - x0, x = (x0 + x1) / 2, D = z1 - z0, z = (z0 + z1) / 2, t = sl.t, tr = color(r.trim);
  for (const [k, on] of [[-1, Math.abs(x0 - sl.x0) < 1e-3], [1, Math.abs(x1 - sl.x1) < 1e-3]]) if (on && sl.ends[k > 0 ? 1 : 0]) out.push({ g: ubox(L.MAALI), m: scale(x + k * (W / 2 + 0.014), t / 2 - 0.035, z, 0.028, t + 0.1, D), c: tr });
  if (Math.abs(z1 - sl.len) < 1e-3) { out.push({ g: ubox(L.MAALI), m: scale(x, t / 2 - 0.045, z1 + 0.013, W, t + 0.05, 0.026), c: tr }); if (r.gutter !== undefined) out.push({ g: ugutter, m: scale(x, t - 0.075, z1 + 0.095, W, 1, 1), c: color(r.gutter) }); }
  if (z0 < sl.z0 + 1e-3) out.push({ g: ubox(r.l === L.KATTO ? L.SILEA : r.l), m: scale(x, t + 0.012, r.mono ? z0 + 0.06 : 0.1, W, 0.03, r.mono ? 0.14 : 0.24), c: color(r.c) });
  return out;
}
export const roofShape = r => uroof(r.l, r.c, r.under ?? 0xd8d2c4), roofDark = r => uroof(r.l, r.c, 0x2a231c);
export function drawRoof(s, r, far) {
  for (const side of [1, -1]) {
    if (r.mono && side < 0) continue;
    const sl = slope(r, side), W = sl.x1 - sl.x0, x = (sl.x0 + sl.x1) / 2;
    s.add(roofShape(r), at.multiplyMatrices(sl.m, scale(x, sl.t / 2, (sl.z0 + sl.len) / 2, W, sl.t, sl.len - sl.z0)));
    if (!far) for (const p of roofTrim(r, sl, sl.x0, sl.x1, sl.z0, sl.len)) s.add(p.g, at.multiplyMatrices(sl.m, p.m), p.c);
    else s.add(ubox(L.MAALI), at.multiplyMatrices(sl.m, scale(x, sl.t / 2 - 0.03, sl.len + 0.01, W, sl.t + 0.06, 0.03)), color(r.trim));
  }
}
export const seeded = (i, k = 0) => rng((i + 1) * 7919 + k * 104729);
/** Corners of a ramp in the building's frame: top edge, foot, and both sunk into the ground. */
export function rampPoints(r) {
  const p = (x, y, z) => pt(r.m, r.x + x, y, z), { w, len, y0, y1 } = r, low = Math.min(y0, y1) - 0.6, k = w + Math.min(1.2, y0 - y1);
  return { a: p(-w, y0, 0), b: p(w, y0, 0), c: p(w, y1, len), d: p(-w, y1, len), e: p(-k, low, 0), f: p(k, low, 0), g: p(k, low, len + 0.5), h: p(-k, low, len + 0.5) };
}
export function drawRamp(s, r) {
  const q = rampPoints(r), c = [0.8, 0.78, 0.74], g = [0.42, 0.44, 0.32];
  s.quad(q.d, q.c, q.b, q.a, L.SORA, c); s.quad(q.h, q.g, q.c, q.d, L.SORA, c);
  s.quad(q.e, q.h, q.d, q.a, L.SORA, g); s.quad(q.g, q.f, q.b, q.c, L.SORA, g);
}
