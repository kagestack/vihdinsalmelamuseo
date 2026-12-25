// Questions about the real map: footprints as rectangles, nearest road and shore, what is free ground
import { K } from './kartta.js';
import * as piha from './yard.js';
export const groundAt = piha.groundAt;

/* ---------- index grids ---------- */
class Grid {
  constructor(size) { this.s = size; this.m = new Map(); }
  add(o, x0, z0, x1, z1) {
    const s = this.s;
    for (let i = Math.floor(x0 / s); i <= Math.floor(x1 / s); i++) for (let j = Math.floor(z0 / s); j <= Math.floor(z1 / s); j++) {
      const k = i * 4096 + j, l = this.m.get(k); l ? l.push(o) : this.m.set(k, [o]);
    }
  }
  near(x, z, r) {
    const out = new Set(), s = this.s;
    for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) {
      const l = this.m.get(i * 4096 + j); if (l) for (const o of l) out.add(o);
    }
    return out;
  }
}
const segDist = (x, z, s) => {
  const t = Math.max(0, Math.min(1, ((x - s.x) * s.dx + (z - s.z) * s.dz) / s.l2)), px = s.x + s.dx * t, pz = s.z + s.dz * t;
  return { d: Math.hypot(x - px, z - pz), x: px, z: pz, t, s };
};
const addLine = (grid, p, extra) => {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const s = { x: p[i], z: p[i + 1], dx: p[i + 2] - p[i], dz: p[i + 3] - p[i + 1], ...extra }; s.l2 = s.dx * s.dx + s.dz * s.dz;
    if (s.l2 < 1e-4) continue;
    s.l = Math.sqrt(s.l2);
    grid.add(s, Math.min(p[i], p[i + 2]), Math.min(p[i + 1], p[i + 3]), Math.max(p[i], p[i + 2]), Math.max(p[i + 1], p[i + 3]));
  }
};

/* ---------- roads ---------- */
const HALF = { trunk: 5, tertiary: 3.3, unclassified: 3, residential: 2.5, service: 1.7, unknown: 1.35, track: 1.35, cycleway: 1.4, path: 0.55, footway: 0.55, steps: 0.9, bridleway: 0.55 };
export const halfWidth = r => HALF[r.c] ?? 1.6;
export const DRIVEN = new Set(['trunk', 'tertiary', 'unclassified', 'residential', 'service', 'unknown']);
const roads = new Grid(50);
K.roads.forEach((r, i) => { r.i = i; addLine(roads, r.p, { r }); });
/** Nearest road centre line: {d, x, z, s: segment with its road r}. d is measured from the centre. */
export function nearRoad(x, z, max = 60, ok) {
  let best = null;
  for (const s of roads.near(x, z, max)) { if (ok && !ok(s.r)) continue; const h = segDist(x, z, s); if (h.d < max && (!best || h.d < best.d)) best = h; }
  return best;
}
/** Distance to the nearest road edge, negative on the road. */
export function offRoad(x, z, max = 12) {
  let d = max;
  for (const s of roads.near(x, z, max + 5)) d = Math.min(d, segDist(x, z, s).d - halfWidth(s.r));
  return d;
}

/* ---------- areas ---------- */
const inRing = (r, x, z) => {
  let c = false;
  for (let i = 0, j = r.length - 2; i < r.length; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c;
  return c;
};
const area = list => {
  const g = new Grid(120);
  for (const rings of list) {
    const b = [1e9, 1e9, -1e9, -1e9], r = rings[0];
    for (let i = 0; i < r.length; i += 2) { b[0] = Math.min(b[0], r[i]); b[1] = Math.min(b[1], r[i + 1]); b[2] = Math.max(b[2], r[i]); b[3] = Math.max(b[3], r[i + 1]); }
    g.add({ rings, b }, ...b);
  }
  return (x, z) => {
    for (const { rings, b } of g.near(x, z, 0)) if (x > b[0] && x < b[2] && z > b[1] && z < b[3] && inRing(rings[0], x, z) && !rings.slice(1).some(h => inRing(h, x, z))) return true;
    return false;
  };
};
export const inWater = area(K.water.map(w => w.r)), inField = area(K.fields), inForest = area(K.forest), inRes = area(K.residential);
const shores = new Grid(60);
for (const w of K.water) if (w.c !== 'river' && w.c !== 'stream') for (const r of w.r) addLine(shores, r, { w });
/** Nearest lake shore: the point and the direction out to the water. */
export function nearShore(x, z, max = 80) {
  let best = null;
  for (const s of shores.near(x, z, max)) { const h = segDist(x, z, s); if (h.d < max && (!best || h.d < best.d)) best = h; }
  if (!best) return null;
  const { s } = best; let nx = s.dz / s.l, nz = -s.dx / s.l;
  if (!inWater(best.x + nx * 1.5, best.z + nz * 1.5)) { nx = -nx; nz = -nz; }
  best.nx = nx; best.nz = nz; return best;
}
/** Height of the lake: the ground module knows it if it can, otherwise the lowest ground at the shore. */
export function waterY(x, z) {
  const y = piha.waterAt?.(x, z); if (Number.isFinite(y)) return y;
  const s = nearShore(x, z, 60); return s ? groundAt(s.x, s.z) - 0.15 : groundAt(x, z);
}

/* ---------- footprints ---------- */
const cluster = (vals, tol) => { // near-equal coordinates become one
  const s = [...vals].sort((a, b) => a - b), out = []; let g = [s[0]];
  for (let i = 1; i < s.length; i++) if (s[i] - g[g.length - 1] < tol) g.push(s[i]); else { out.push(g.reduce((a, b) => a + b) / g.length); g = [s[i]]; }
  out.push(g.reduce((a, b) => a + b) / g.length); return out;
};
/** Turn an outline into a frame (x, z, ang) and rectangles in it, biggest first. ang turns local +x onto the long side. */
export function footprint(p) {
  const pts = []; for (let i = 0; i + 3 < p.length; i += 2) pts.push([p[i], p[i + 1]]);
  let sx = 0, sy = 0, cx = 0, cz = 0, a2 = 0; const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz), t = Math.atan2(dz, dx) * 4, c = a[0] * b[1] - b[0] * a[1];
    sx += l * Math.cos(t); sy += l * Math.sin(t); a2 += c; cx += (a[0] + b[0]) * c; cz += (a[1] + b[1]) * c;
  }
  cx /= 3 * a2; cz /= 3 * a2;
  const th = Math.atan2(sy, sx) / 4, cs = Math.cos(th), sn = Math.sin(th), loc = pts.map(([x, z]) => [(x - cx) * cs + (z - cz) * sn, -(x - cx) * sn + (z - cz) * cs]);
  let skew = 0, len = 0;
  for (let i = 0; i < n; i++) { const a = loc[i], b = loc[(i + 1) % n], dx = Math.abs(b[0] - a[0]), dz = Math.abs(b[1] - a[1]); len += dx + dz; skew += Math.min(dx, dz); }
  const f = { x: cx, z: cz, ang: -th, area: Math.abs(a2 / 2), square: skew / len < 0.05, outline: loc, rects: [] };
  if (a2 < 0) f.outline = loc.slice().reverse();
  const xs = cluster(loc.map(q => q[0]), 0.7), zs = cluster(loc.map(q => q[1]), 0.7), ring = loc.flat(), nx = xs.length - 1, nz = zs.length - 1;
  if (!f.square || nx < 1 || nz < 1) { f.rects = [{ x0: xs[0], x1: xs[nx], z0: zs[0], z1: zs[nz] }]; return finish(f); }
  const inside = [], left = []; let todo = 0;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const k = inRing(ring, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2); inside.push(k); left.push(k); if (k) todo++; }
  for (let guard = 0; todo > 0 && guard < 8; guard++) {
    let best = null;
    for (let j0 = 0; j0 < nz; j0++) for (let i0 = 0; i0 < nx; i0++) for (let j1 = j0; j1 < nz; j1++) for (let i1 = i0; i1 < nx; i1++) {
      let ok = true, fresh = 0;
      for (let j = j0; j <= j1 && ok; j++) for (let i = i0; i <= i1; i++) { const k = j * nx + i; if (!inside[k]) { ok = false; break; } if (left[k]) fresh += (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]); }
      if (!ok || !fresh) continue;
      const w = xs[i1 + 1] - xs[i0], d = zs[j1 + 1] - zs[j0], s = fresh + w * d * 0.15; if (!best || s > best.s) best = { s, i0, i1, j0, j1 };
    }
    if (!best) break;
    for (let j = best.j0; j <= best.j1; j++) for (let i = best.i0; i <= best.i1; i++) if (left[j * nx + i]) { left[j * nx + i] = false; todo--; }
    f.rects.push({ x0: xs[best.i0], x1: xs[best.i1 + 1], z0: zs[best.j0], z1: zs[best.j1 + 1] });
  }
  return finish(f);
}
function finish(f) { // main rectangle at the middle with its long side along x
  let m = f.rects[0]; const w = m.x1 - m.x0, d = m.z1 - m.z0, ox = (m.x0 + m.x1) / 2, oz = (m.z0 + m.z1) / 2, turn = d > w;
  // game position of a local point: x = X + lx cos(ang) + lz sin(ang), z = Z - lx sin(ang) + lz cos(ang)
  const c = Math.cos(f.ang), s = Math.sin(f.ang); f.x += ox * c + oz * s; f.z += -ox * s + oz * c;
  const T = turn ? (x, z) => [-(z - oz), x - ox] : (x, z) => [x - ox, z - oz];
  if (turn) f.ang += Math.PI / 2;
  f.rects = f.rects.map(r => { const a = T(r.x0, r.z0), b = T(r.x1, r.z1); return { x0: Math.min(a[0], b[0]), x1: Math.max(a[0], b[0]), z0: Math.min(a[1], b[1]), z1: Math.max(a[1], b[1]) }; });
  f.outline = f.outline.map(q => T(q[0], q[1]));
  f.cos = Math.cos(f.ang); f.sin = Math.sin(f.ang); f.w = f.rects[0].x1 * 2; f.d = f.rects[0].z1 * 2;
  let r = 0; for (const q of f.outline) r = Math.max(r, Math.hypot(...q)); f.r = r; return f;
}
export const toWorld = (f, x, z) => [f.x + x * f.cos + z * f.sin, f.z - x * f.sin + z * f.cos];
export const toLocal = (f, x, z) => { const a = x - f.x, b = z - f.z; return [a * f.cos - b * f.sin, a * f.sin + b * f.cos]; };

/* ---------- buildings and reserved ground ---------- */
const houses = new Grid(40), taken = new Grid(20);
export const PRINTS = K.buildings.map((b, i) => { const f = footprint(b.p); f.i = i; f.b = b; houses.add(f, f.x - f.r, f.z - f.r, f.x + f.r, f.z + f.r); return f; });
export const printsNear = (x, z, r) => [...houses.near(x, z, r)].filter(f => Math.hypot(f.x - x, f.z - z) < r + f.r);
/** Distance from a point to the nearest building wall (0 inside). */
export function offHouse(x, z, max = 12) {
  let d = max;
  for (const f of houses.near(x, z, max)) {
    const [a, b] = toLocal(f, x, z);
    for (const r of f.rects) d = Math.min(d, Math.hypot(Math.max(r.x0 - a, 0, a - r.x1), Math.max(r.z0 - b, 0, b - r.z1)));
  }
  return d;
}
/** Is a circle clear of houses, roads, water and things already placed? */
export function free(x, z, r, o = {}) {
  if (offHouse(x, z, r + 1) < r || offRoad(x, z, r + 1) < r - (o.road || 0) || (!o.wet && inWater(x, z))) return false;
  for (const t of taken.near(x, z, r)) if (Math.hypot(t.x - x, t.z - z) < r + t.r) return false;
  return true;
}
export const take = (x, z, r) => { const t = { x, z, r }; taken.add(t, x - r, z - r, x + r, z + r); return t; };
