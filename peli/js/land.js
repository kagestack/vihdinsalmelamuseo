// The land itself: heights, roads, streams, water and ground cover of the whole map. Nothing is drawn here.
import { K } from './kartta.js';

const packed = await fetch(new URL('../data/maa.bin', import.meta.url));
const raw = await new Response(packed.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
const headSize = new DataView(raw).getUint32(0, true);
/** Grid size, water levels and so on, written by tools/bake.py. */
export const HEAD = JSON.parse(new TextDecoder().decode(new Uint8Array(raw, 4, headSize)));
const parts = [];
{
  let at = 4 + headSize;
  for (const size of HEAD.sizes) { parts.push([at, size]); at += size + (4 - size % 4) % 4; }
}
const view = (Type, k) => new Type(raw, parts[k][0], parts[k][1] / Type.BYTES_PER_ELEMENT);

export const LAKE = HEAD.lake;
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

/* ---------- heights on a 4 m grid ---------- */
const { nx, nz, step, x0: gx, z0: gz } = HEAD;
export const heights = new Float32Array(nx * nz);
{
  const d = view(Int16Array, 0), q = new Int32Array(nx * nz);
  for (let j = 0, k = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++, k++) {
      const left = i ? q[k - 1] : 0, up = j ? q[k - nx] : 0, corner = i && j ? q[k - nx - 1] : 0;
      q[k] = j ? (i ? d[k] + up - corner + left : d[k] + up) : d[k] + left;
      heights[k] = q[k] * HEAD.unit;
    }
  }
}
/** Rough hills far outside the map, treetops included. */
export const FAR = { ...HEAD.far, h: Float32Array.from(view(Int16Array, 1), v => v / 10) };

// quadratic B-spline, so slopes change without creases
function base(x, z) {
  const u = clamp((x - gx) / step, 1, nx - 2.001), v = clamp((z - gz) / step, 1, nz - 2.001);
  const i = Math.floor(u + 0.5), j = Math.floor(v + 0.5), s = u - i + 0.5, t = v - j + 0.5;
  const a0 = 0.5 * (1 - s) * (1 - s), a2 = 0.5 * s * s, a1 = 1 - a0 - a2;
  const b0 = 0.5 * (1 - t) * (1 - t), b2 = 0.5 * t * t, b1 = 1 - b0 - b2;
  const k = j * nx + i, p = k - nx, q = k + nx, H = heights;
  return b0 * (a0 * H[p - 1] + a1 * H[p] + a2 * H[p + 1]) + b1 * (a0 * H[k - 1] + a1 * H[k] + a2 * H[k + 1])
    + b2 * (a0 * H[q - 1] + a1 * H[q] + a2 * H[q + 1]);
}

const NOISE = new Float32Array(65536);
for (let i = 0, s = 7; i < 65536; i++) { s = Math.imul(s ^ (s >>> 15), 0x2c1b3c6d) + 0x6d2b79f5 | 0; NOISE[i] = (s >>> 0) / 4294967296; }
/** Value noise, 0..1, one lump per unit. */
export function noise(x, z) {
  const i = Math.floor(x), j = Math.floor(z);
  let f = x - i, g = z - j; f = f * f * (3 - 2 * f); g = g * g * (3 - 2 * g);
  const a = (j & 255) << 8, b = (j + 1 & 255) << 8, c = i & 255, d = i + 1 & 255;
  return (NOISE[a | c] * (1 - f) + NOISE[a | d] * f) * (1 - g) + (NOISE[b | c] * (1 - f) + NOISE[b | d] * f) * g;
}

/* ---------- what grows where, on a 2 m grid ---------- */
export const MEADOW = 0, FOREST = 1, YARD = 2, WET = 3, WATER = 4, FIELD = 8; // fields: FIELD + crop
/** Crops in late July: colour of the standing crop, its height, and how much bare soil shows. */
export const CROPS = [
  { name: 'ohra', color: [0.44, 0.36, 0.13], tall: 0.62 }, { name: 'kaura', color: [0.33, 0.36, 0.13], tall: 0.75 },
  { name: 'heinä', color: [0.33, 0.34, 0.12], tall: 0.10 }, { name: 'nurmi', color: [0.17, 0.28, 0.06], tall: 0.34 },
  { name: 'vehnä', color: [0.36, 0.33, 0.12], tall: 0.68 }];
export const RASTER = { x0: gx, z0: gz, step: 2, nx: 2500, nz: 1750 };
const cover = new Uint8Array(RASTER.nx * RASTER.nz);
function fill(rings, value) { // even-odd scan lines
  const edges = [], S = RASTER.step; let lo = 1e9, hi = -1e9;
  for (const r of rings) for (let i = 0, n = r.length; i < n; i += 2) {
    const ax = (r[i] - gx) / S, az = (r[i + 1] - gz) / S, bx = (r[(i + 2) % n] - gx) / S, bz = (r[(i + 3) % n] - gz) / S;
    if (az === bz) continue;
    edges.push(az < bz ? [az, bz, ax, bx] : [bz, az, bx, ax]); lo = Math.min(lo, az, bz); hi = Math.max(hi, az, bz);
  }
  edges.sort((a, b) => a[0] - b[0]);
  const xs = [];
  for (let j = Math.max(0, Math.floor(lo)); j < Math.min(RASTER.nz, hi + 1); j++) {
    const z = j + 0.5; xs.length = 0;
    for (const e of edges) { if (e[0] > z) break; if (e[1] > z) xs.push(e[2] + (e[3] - e[2]) * (z - e[0]) / (e[1] - e[0])); }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const a = Math.max(0, Math.round(xs[k])), b = Math.min(RASTER.nx, Math.round(xs[k + 1]));
      if (b > a) cover.fill(value, j * RASTER.nx + a, j * RASTER.nx + b);
    }
  }
}
const ringArea = r => { let a = 0; for (let i = 0, n = r.length; i < n; i += 2) a += r[i] * r[(i + 3) % n] - r[(i + 2) % n] * r[i + 1]; return Math.abs(a / 2); };
/** Crop of field k: small plots are hay or ley, large ones grain. */
export const cropOf = K.fields.map((f, k) => {
  const a = ringArea(f[0]), r = NOISE[k * 37 + 11];
  return a < 9000 ? (r < 0.5 ? 3 : 2) : [0, 1, 2, 3, 4, 0][Math.floor(r * 6)];
});
for (const f of K.forest) fill(f, FOREST);
for (const f of K.residential) fill(f, YARD);
K.fields.forEach((f, k) => fill(f, FIELD + cropOf[k]));
for (const f of K.wetland) fill(f, WET);
for (const w of K.water) fill(w.r, WATER);
export function coverAt(x, z) {
  const i = Math.floor((x - gx) / 2), j = Math.floor((z - gz) / 2);
  return i < 0 || j < 0 || i >= RASTER.nx || j >= RASTER.nz ? FOREST : cover[j * RASTER.nx + i];
}
// small bumps: strong on the forest floor, none on the museum yard
const rough = new Float32Array(nx * nz);
for (let j = 0, k = 0; j < nz; j++) for (let i = 0; i < nx; i++, k++) {
  const x = gx + i * step, z = gz + j * step, c = coverAt(x, z);
  const v = c === FOREST ? 0.75 : c === WATER ? 0 : c === WET ? 0.12 : c === YARD ? 0.16 : c >= FIELD ? 0.06 : 0.3;
  rough[k] = v * smooth(30, 70, Math.hypot(x, z - 6));
}
function bumps(x, z) {
  const u = clamp((x - gx) / step, 0, nx - 1.001), v = clamp((z - gz) / step, 0, nz - 1.001);
  const i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = j * nx + i;
  const r = (rough[k] * (1 - f) + rough[k + 1] * f) * (1 - g) + (rough[k + nx] * (1 - f) + rough[k + nx + 1] * f) * g;
  return r < 0.01 ? 0 : r * ((noise(x * 0.11, z * 0.11) - 0.5) * 1.3 + (noise(x * 0.37 + 9, z * 0.37) - 0.5) * 0.42);
}

/* ---------- roads ---------- */
// hw: half width; edge: level shoulder; ditch: depth; reach: how far the grading runs out; lines: painted
const KINDS = {
  trunk: { hw: 5.0, edge: 0.9, ditch: 0.75, reach: 15, stripes: 1 }, tertiary: { hw: 3.3, edge: 0.6, ditch: 0.5, reach: 12, stripes: 0.6 },
  unclassified: { hw: 3.0, edge: 0.5, ditch: 0.42, reach: 11 }, residential: { hw: 2.5, edge: 0.4, ditch: 0.32, reach: 9 },
  service: { hw: 1.7, edge: 0.35, ditch: 0.1, reach: 7 }, track: { hw: 1.35, edge: 0.3, ditch: 0, reach: 6, middle: 1 },
  unknown: { hw: 1.35, edge: 0.3, ditch: 0, reach: 6, middle: 0.8 }, cycleway: { hw: 1.4, edge: 0.3, ditch: 0, reach: 5 },
  path: { hw: 0.55, edge: 0.2, ditch: 0, reach: 3, trail: 1 } };
KINDS.footway = KINDS.path; KINDS.bridleway = KINDS.path;
const paved = r => r.s === 'paved' || r.c === 'trunk' || r.c === 'tertiary' || r.c === 'cycleway' && r.s !== 'unpaved';

function unpack(k, count) {
  const head = new Int32Array(raw, parts[k][0], count * 3), body = new Int16Array(raw, parts[k][0] + count * 12, (parts[k][1] - count * 12) / 2);
  const out = []; let o = 0;
  for (let i = 0; i < count; i++) {
    const n = head[i * 3], p = new Float64Array(n * 3); let x = head[i * 3 + 1], z = head[i * 3 + 2];
    for (let j = 0; j < n; j++, o += 3) { x += body[o]; z += body[o + 1]; p[j * 3] = x / 100; p[j * 3 + 1] = body[o + 2] / 100; p[j * 3 + 2] = z / 100; }
    out.push(p);
  }
  return out;
}
/** All roads: map entry, kind and centre line p = [x, y, z, ...] about every 6 m; bridge spans in points. */
export const ROADS = unpack(3, HEAD.roads).map((p, i) => {
  const r = K.roads[i];
  return { i, name: r.n, cls: r.c, limit: r.v, paved: paved(r), kind: KINDS[r.c] || KINDS.unknown, p, span: null };
});
export const STREAMS = unpack(4, HEAD.streams);
/** The museum's own drive: the map has only a footpath here. */
export const DRIVE = Object.assign(ROADS[HEAD.drive], { kind: KINDS.service, cls: 'service' });

// the gravel in front of the porch and the walk to the steps
for (const [hw, ...p] of [[4.5, 0.4, 0, 15.3, 4, 0, 15.3], [0.75, 0.96, 0, 8.4, 0.96, 0, 13.6]]) {
  ROADS.push({ i: ROADS.length, name: null, cls: 'service', limit: null, paved: false, p: Float64Array.from(p), span: null, kind: { hw, edge: 0.3, ditch: 0, reach: 3 } });
}

/** Point s metres along a centre line: [x, y, z, dx, dz]. */
export function along(p, s) {
  for (let i = 0; i + 5 < p.length; i += 3) {
    const dx = p[i + 3] - p[i], dz = p[i + 5] - p[i + 2], l = Math.hypot(dx, dz);
    if (s <= l || i + 8 >= p.length) { const t = clamp(s / l, 0, 1); return [p[i] + dx * t, p[i + 1] + (p[i + 4] - p[i + 1]) * t, p[i + 2] + dz * t, dx / l, dz / l]; }
    s -= l;
  }
  return [p[0], p[1], p[2], 0, 1];
}
/** Bridges: {road, a, b} with a and b the ends of the deck as from along(). */
export const BRIDGES = HEAD.bridges.map(([i, s, half]) => {
  const r = ROADS[i], a = along(r.p, s - half), b = along(r.p, s + half), out = []; let run = 0;
  for (let k = 0; k < r.p.length; k += 3) {
    if (k) { const l = Math.hypot(r.p[k] - r.p[k - 3], r.p[k + 2] - r.p[k - 1]), e = run + l; if (run < s - half && e >= s - half) out.push(...a.slice(0, 3)); if (run < s + half && e >= s + half) out.push(...b.slice(0, 3)); run = e; }
    if (Math.abs(run - s) > half + 0.5) out.push(r.p[k], r.p[k + 1], r.p[k + 2]);
  }
  r.p = Float64Array.from(out); const k = out.findIndex((v, j) => j % 3 === 0 && v === a[0] && out[j + 2] === a[2]) / 3;
  r.span = [k, k + 1]; return { road: r, a, b, half };
});

// segments of roads and streams, listed per 16 m cell
const CELL = 16, cw = Math.ceil(5000 / CELL), ch = Math.ceil(3504 / CELL);
function index(lines) { // lines: {p, reach, skip}
  const seg = [], ref = [], lists = new Map();
  lines.forEach(({ p, reach, skip }, i) => {
    for (let k = 0; k + 5 < p.length; k += 3) {
      const id = ref.length; seg.push(p[k], p[k + 1], p[k + 2], p[k + 3], p[k + 4], p[k + 5]); ref.push(skip && skip[0] === k / 3 ? -1 - i : i);
      const lx = Math.min(p[k], p[k + 3]) - reach, hx = Math.max(p[k], p[k + 3]) + reach, lz = Math.min(p[k + 2], p[k + 5]) - reach, hz = Math.max(p[k + 2], p[k + 5]) + reach;
      for (let b = Math.max(0, Math.floor((lz - gz) / CELL)); b <= Math.min(ch - 1, Math.floor((hz - gz) / CELL)); b++)
        for (let a = Math.max(0, Math.floor((lx - gx) / CELL)); a <= Math.min(cw - 1, Math.floor((hx - gx) / CELL)); a++) {
          const c = b * cw + a; lists.has(c) ? lists.get(c).push(id) : lists.set(c, [id]);
        }
    }
  });
  const start = new Int32Array(cw * ch + 1), ids = []; for (let c = 0; c < cw * ch; c++) { start[c] = ids.length; const l = lists.get(c); if (l) ids.push(...l); } start[cw * ch] = ids.length;
  return { seg: Float32Array.from(seg), ref: Int32Array.from(ref), start, ids: Int32Array.from(ids) };
}
const RI = index(ROADS.map(r => ({ p: r.p, reach: r.kind.hw + r.kind.edge + r.kind.reach, skip: r.span })));
const SI = index(STREAMS.map(p => ({ p, reach: 5 })));
const R_HW = Float32Array.from(ROADS, r => r.kind.hw), R_EDGE = Float32Array.from(ROADS, r => r.kind.edge), R_DITCH = Float32Array.from(ROADS, r => r.kind.ditch), R_REACH = Float32Array.from(ROADS, r => r.kind.reach);
const cellAt = (x, z) => { const i = Math.floor((x - gx) / CELL), j = Math.floor((z - gz) / CELL); return i < 0 || j < 0 || i >= cw || j >= ch ? -1 : j * cw + i; };

/** Cross-section of one road where the open ground is at h and the road at y; t: metres from the shoulder. */
function section(i, y, h, t) {
  if (t <= 0) return y;
  const wide = clamp(3 + 2.1 * Math.abs(y - h), 3, R_REACH[i]), dip = R_DITCH[i] * clamp(1.15 - (y - h) * 1.3, 0, 1);
  const u = t / 2.3, bed = u < 1 && dip > 0 ? Math.sin(Math.PI * u) ** 2 * dip : 0;
  return y + (h - y) * smooth(0.5, wide, t) - bed;
}
/** Height of the ground; under a bridge this is the bed, see surfaceAt. */
export function groundAt(x, z) {
  let h = base(x, z) + bumps(x, z);
  const c = cellAt(x, z); if (c < 0) return h;
  for (let a = SI.start[c], b = SI.start[c + 1]; a < b; a++) {
    const k = SI.ids[a] * 6, S = SI.seg, dx = S[k + 3] - S[k], dz = S[k + 5] - S[k + 2];
    const t = clamp(((x - S[k]) * dx + (z - S[k + 2]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - S[k] - dx * t, z - S[k + 2] - dz * t);
    const y = S[k + 1] + (S[k + 4] - S[k + 1]) * t + Math.max(0, d - 0.6) * 0.62; if (y < h) h = y;
  }
  const a = RI.start[c], b = RI.start[c + 1]; if (a === b) return h;
  let sum = 0, all = 0, last = -1, near = 1e9, ny = 0;
  for (let n = a; n <= b; n++) {
    const id = n < b ? RI.ids[n] : -1, i = n < b ? RI.ref[id] : -2;
    if (n < b && i < 0) continue;
    if (i !== last) {
      if (last >= 0) {
        const t = near - R_HW[last] - R_EDGE[last], R = R_REACH[last];
        if (t < R) { const u = Math.max(0, t) / R, w = (1 - u) * (1 - u) / (u * u + 1e-4); sum += w * section(last, ny, h, t); all += w; }
      }
      last = i; near = 1e9;
    }
    if (n === b) break;
    const k = id * 6, S = RI.seg, dx = S[k + 3] - S[k], dz = S[k + 5] - S[k + 2];
    const t = clamp(((x - S[k]) * dx + (z - S[k + 2]) * dz) / (dx * dx + dz * dz), 0, 1), d = Math.hypot(x - S[k] - dx * t, z - S[k + 2] - dz * t);
    if (d < near) { near = d; ny = S[k + 1] + (S[k + 4] - S[k + 1]) * t; }
  }
  return all > 0 ? sum / all : h;
}
const spot = { edge: 99, lat: 0, road: null, y: 0, dx: 0, dz: 1 };
/** Nearest road: edge = metres outside its edge (negative on the road). The returned object is reused. */
export function roadAt(x, z) {
  spot.edge = 99; spot.road = null; const c = cellAt(x, z); if (c < 0) return spot;
  for (let a = RI.start[c], b = RI.start[c + 1]; a < b; a++) {
    const id = RI.ids[a], i = RI.ref[id] < 0 ? -1 - RI.ref[id] : RI.ref[id], k = id * 6, S = RI.seg, dx = S[k + 3] - S[k], dz = S[k + 5] - S[k + 2], l2 = dx * dx + dz * dz;
    const t = clamp(((x - S[k]) * dx + (z - S[k + 2]) * dz) / l2, 0, 1), ex = x - S[k] - dx * t, ez = z - S[k + 2] - dz * t, d = Math.hypot(ex, ez), e = d - R_HW[i];
    if (e < spot.edge) { const l = Math.sqrt(l2); spot.edge = e; spot.road = ROADS[i]; spot.lat = (ex * dz - ez * dx) / l; spot.y = S[k + 1] + (S[k + 4] - S[k + 1]) * t; spot.dx = dx / l; spot.dz = dz / l; }
  }
  return spot;
}
/** Closest point of a road one can drive on: {x, y, z, dx, dz}. */
export function nearestRoad(x, z) {
  let best = 1e12, out = null;
  for (const r of ROADS) {
    if (r.kind.trail || r.cls === 'cycleway' || r.p.length < 9) continue; const p = r.p;
    for (let k = 0; k + 5 < p.length; k += 3) {
      const d = (p[k] - x) ** 2 + (p[k + 2] - z) ** 2; if (d >= best) continue;
      const dx = p[k + 3] - p[k], dz = p[k + 5] - p[k + 2], l = Math.hypot(dx, dz) || 1; best = d; out = { x: p[k], y: p[k + 1], z: p[k + 2], dx: dx / l, dz: dz / l };
    }
  }
  return out;
}
/** The bridge deck at a point, or null. */
export function deckAt(x, z, extra = 0) {
  for (const b of BRIDGES) {
    const dx = b.b[0] - b.a[0], dz = b.b[2] - b.a[2], l2 = dx * dx + dz * dz, t = ((x - b.a[0]) * dx + (z - b.a[2]) * dz) / l2;
    if (t < 0 || t > 1) continue;
    if (Math.abs((x - b.a[0]) * dz - (z - b.a[2]) * dx) / Math.sqrt(l2) < b.road.kind.hw + 0.5 + extra) return b.a[1] + (b.b[1] - b.a[1]) * t;
  }
  return null;
}
/** Ground or bridge deck. */
export function surfaceAt(x, z) { const g = groundAt(x, z), d = deckAt(x, z); return d === null ? g : Math.max(g, d); }

/* ---------- water ---------- */
export const CELLS = { nx: HEAD.cells[0], nz: HEAD.cells[1], step: 16, id: view(Uint8Array, 2) };
/** Level of the water body around a point, or -1e9 on dry land. Compare with the ground to know the depth. */
export function waterAt(x, z) {
  const i = Math.floor((x - gx) / 16), j = Math.floor((z - gz) / 16); if (i < 0 || j < 0 || i >= CELLS.nx || j >= CELLS.nz) return -1e9;
  const c = CELLS.id[j * CELLS.nx + i]; return c ? HEAD.levels[c - 1] : -1e9;
}

/* ---------- buildings, only to keep other things out of them ---------- */
const HOUSES = new Map();
for (const { p } of K.buildings) {
  const b = { p, x0: 1e9, x1: -1e9, z0: 1e9, z1: -1e9 };
  for (let i = 0; i < p.length; i += 2) { b.x0 = Math.min(b.x0, p[i]); b.x1 = Math.max(b.x1, p[i]); b.z0 = Math.min(b.z0, p[i + 1]); b.z1 = Math.max(b.z1, p[i + 1]); }
  for (let j = Math.floor(b.z0 / 32) - 1; j <= Math.floor(b.z1 / 32) + 1; j++) for (let i = Math.floor(b.x0 / 32) - 1; i <= Math.floor(b.x1 / 32) + 1; i++) {
    const k = i + ',' + j; (HOUSES.get(k) || HOUSES.set(k, []).get(k)).push(b);
  }
}
/** Metres to the nearest building wall if closer than 30 m, 0 inside. */
export function houseNear(x, z) {
  let best = 30;
  for (const b of HOUSES.get(Math.floor(x / 32) + ',' + Math.floor(z / 32)) || []) {
    if (x < b.x0 - best || x > b.x1 + best || z < b.z0 - best || z > b.z1 + best) continue;
    const p = b.p; let odd = false;
    for (let i = 0, n = p.length; i < n; i += 2) {
      const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n], dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1;
      const t = clamp(((x - ax) * dx + (z - az) * dz) / l2, 0, 1); best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
      if (az > z !== bz > z && x < ax + dx * (z - az) / dz) odd = !odd;
    }
    if (odd) return 0;
  }
  return best;
}
