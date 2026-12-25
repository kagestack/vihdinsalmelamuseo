// Geometry helpers. All UVs are in metres / texture size, with the wood grain along u.
import * as THREE from 'three';
export const TU = 1.7, TV = 0.85; // metres covered by one wood texture (along / across the grain)
export function rng(seed) { let s = seed >>> 0 || 1; return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
export function build(P, N, U, I) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2)); g.setIndex(I); return g; }

// Box with a small chamfer whose normals blend, so every edge catches light. grain: 0 x, 1 y, 2 z
export function box(w, h, d, { c = 0.006, grain = -1, tu = TU, tv = TV, ou = 0, ov = 0 } = {}) {
  const H = [w / 2, h / 2, d / 2]; if (grain < 0) grain = w >= h && w >= d ? 0 : h >= d ? 1 : 2; c = Math.min(c, H[0] * 0.45, H[1] * 0.45, H[2] * 0.45);
  const P = [], N = [], U = [], I = []; const uvOf = (p, a) => { let u, v; if (a === grain) { u = p[(a + 1) % 3]; v = p[(a + 2) % 3]; } else { u = p[grain]; v = p[3 - a - grain]; } return [u / tu + ou, v / tv + ov + a * 0.31]; };
  const vert = (p, n, a) => { P.push(...p); N.push(...n); U.push(...uvOf(p, a)); return P.length / 3 - 1; };
  const quad = (a, b, cc, dd, n) => { const A = new THREE.Vector3(P[b * 3] - P[a * 3], P[b * 3 + 1] - P[a * 3 + 1], P[b * 3 + 2] - P[a * 3 + 2]), B = new THREE.Vector3(P[cc * 3] - P[a * 3], P[cc * 3 + 1] - P[a * 3 + 1], P[cc * 3 + 2] - P[a * 3 + 2]); A.cross(B); if (A.x * n[0] + A.y * n[1] + A.z * n[2] > 0) I.push(a, b, cc, a, cc, dd); else I.push(a, cc, b, a, dd, cc); };
  const ax = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
  for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = (a + 1) % 3, e = (a + 2) % 3, n = ax[a].map(v => v * s), q = []; for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const p = [0, 0, 0]; p[a] = s * H[a]; p[b] = i * (H[b] - c); p[e] = j * (H[e] - c); q.push(vert(p, n, a)); } quad(...q, n); }
  if (c > 0) {
    for (let a = 0; a < 3; a++) { const b = (a + 1) % 3, e = (a + 2) % 3; for (const s of [-1, 1]) for (const t of [-1, 1]) { const n1 = ax[b].map(v => v * s), n2 = ax[e].map(v => v * t), q = []; for (const [k, one] of [[-1, 1], [1, 1], [1, 0], [-1, 0]]) { const p = [0, 0, 0]; p[a] = k * (H[a] - c); p[b] = s * (one ? H[b] : H[b] - c); p[e] = t * (one ? H[e] - c : H[e]); q.push(vert(p, one ? n1 : n2, b)); } quad(...q, [n1[0] + n2[0], n1[1] + n2[1], n1[2] + n2[2]]); } }
    for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const s = [x, y, z], q = []; for (let a = 0; a < 3; a++) { const p = s.map((v, i) => v * (H[i] - (i === a ? 0 : c))); q.push(vert(p, ax[a].map(v => v * s[a]), 0)); } if (x * y * z > 0) I.push(q[0], q[1], q[2]); else I.push(q[0], q[2], q[1]); }
  }
  return build(P, N, U, I);
}
// Surface of revolution. prof: [[r, y], ...] bottom to top on the outside, then down the inside. a0..a1 gives a shard.
export function lathe(prof, seg = 20, a0 = 0, a1 = Math.PI * 2, tu = 1, tv = 1) {
  const P = [], N = [], U = [], I = [], n = prof.length, sharp = []; let L = 0; const pts = [];
  for (let i = 0; i < n - 1; i++) { const [r0, y0] = prof[i], [r1, y1] = prof[i + 1], l = Math.hypot(r1 - r0, y1 - y0) || 1e-6, nn = [(y1 - y0) / l, (r0 - r1) / l]; sharp.push(nn); pts.push([r0, y0, L, i, 0], [r1, y1, L + l, i, 1]); L += l; }
  const nrm = (i, e) => { const a = sharp[i], j = e ? i + 1 : i - 1, b = sharp[j]; if (!b || a[0] * b[0] + a[1] * b[1] < 0.55) return a; const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y); return [x / l, y / l]; };
  const cols = seg + 1; for (const [r, y, l, i, e] of pts) { const [nr, ny] = nrm(i, e); for (let k = 0; k <= seg; k++) { const a = a0 + (a1 - a0) * k / seg, cs = Math.cos(a), sn = Math.sin(a); P.push(r * cs, y, r * sn); N.push(nr * cs, ny, nr * sn); U.push(l / tu, a * Math.max(r, 0.05) / tv); } }
  for (let i = 0; i < pts.length; i += 2) for (let k = 0; k < seg; k++) { const a = i * cols + k, b = a + cols; I.push(a, b, a + 1, a + 1, b, b + 1); }
  if (a1 - a0 < 6.28) { const shape = prof.map(p => new THREE.Vector2(p[0], p[1])), T = THREE.ShapeUtils.triangulateShape(shape, []); for (const [a, s] of [[a0, 1], [a1, -1]]) { const cs = Math.cos(a), sn = Math.sin(a), o = P.length / 3; for (const p of prof) { P.push(p[0] * cs, p[1], p[0] * sn); N.push(sn * s, 0, -cs * s); U.push(p[0], p[1]); } for (const t of T) I.push(o + t[0], o + t[1], o + t[2], o + t[0], o + t[2], o + t[1]); } }
  return build(P, N, U, I);
}
export const cyl = (r, h, seg = 14, r2 = r) => { const e = Math.min(0.006, r * 0.3); return lathe([[0, -h / 2], [r - e, -h / 2], [r, -h / 2 + e], [r2, h / 2 - e], [r2 - e, h / 2], [0, h / 2]], seg, 0, Math.PI * 2, TU, TV); };
// Broken board lying along x with jagged ends (e0, e1: jag depth)
export function splinter(len, wid, th, e0, e1, seed, tu = TU, tv = TV) {
  const r = rng(seed), k = Math.max(3, Math.min(8, Math.round(wid / 0.022))), pts = [], ou = r() * 3, ov = r() * 3;
  for (let i = 0; i <= k; i++) pts.push([-len / 2 + (e0 ? (i % 2 ? -1 : 1) * e0 * (0.25 + 0.75 * r()) : 0), -wid / 2 + wid * i / k]);
  for (let i = k; i >= 0; i--) pts.push([len / 2 + (e1 ? (i % 2 ? 1 : -1) * e1 * (0.25 + 0.75 * r()) : 0), -wid / 2 + wid * i / k]);
  const P = [], N = [], U = [], I = [], T = THREE.ShapeUtils.triangulateShape(pts.map(p => new THREE.Vector2(...p)), []); const t2 = th / 2, sk = pts.map(() => (r() - 0.5) * Math.min(e0 + e1, 0.12) * 0.7);
  for (const s of [1, -1]) { const o = P.length / 3; pts.forEach((p, i) => { P.push(p[0] + sk[i] * s, p[1], t2 * s); N.push(0, 0, s); U.push(p[0] / tu + ou, p[1] / tv + ov + (s < 0 ? 0.4 : 0)); }); for (const t of T) { const [a, b, c] = t.map(q => pts[q]), cr = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); if (cr * s > 0) I.push(o + t[0], o + t[1], o + t[2]); else I.push(o + t[0], o + t[2], o + t[1]); } }
  for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length, a = pts[i], b = pts[j], o = P.length / 3, dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, n = [-dy / l, dx / l, 0]; const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2; let nx = n[0], ny = n[1]; if (Math.abs(cy) > wid * 0.49 ? ny * cy < 0 : nx * cx < 0) { nx = -nx; ny = -ny; }
    for (const [q, s] of [[i, 1], [j, 1], [j, -1], [i, -1]]) { P.push(pts[q][0] + sk[q] * s, pts[q][1], t2 * s); N.push(nx, ny, 0); U.push(pts[q][0] / tu + ou, s * t2 / tv + ov); }
    const cr = (dx * 0 - 0, (dy * -th) * nx - (dx * -th) * ny); if (cr > 0) I.push(o, o + 1, o + 2, o, o + 2, o + 3); else I.push(o, o + 2, o + 1, o, o + 3, o + 2); }
  return build(P, N, U, I);
}
// Glass broken from one point: polygons on the unit square
export function shatter(seed, spokes = 9) {
  const r = rng(seed), cx = 0.3 + 0.4 * r(), cy = 0.3 + 0.4 * r(), A = []; for (let i = 0; i < spokes; i++) A.push((i + 0.7 * r()) / spokes * Math.PI * 2);
  const rings = [0.1, 0.28, 0.62, 3], out = [], clip = poly => { for (const [ax, lim, s] of [[0, 0, 1], [0, 1, -1], [1, 0, 1], [1, 1, -1]]) { const o = []; poly.forEach((p, i) => { const q = poly[(i + 1) % poly.length], a = (p[ax] - lim) * s, b = (q[ax] - lim) * s; if (a >= 0) o.push(p); if (a * b < 0) { const t = a / (a - b); o.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); poly = o; if (!poly.length) break; } return poly; };
  const J = A.map(() => rings.map(() => 0.75 + 0.5 * r())), pt = (i, k) => { const a = A[i % spokes], q = rings[k] * (k < 3 ? J[i % spokes][k] : 1); return [cx + Math.cos(a) * q, cy + Math.sin(a) * q]; };
  for (let i = 0; i < spokes; i++) { out.push([[cx, cy], pt(i, 0), pt(i + 1, 0)]); for (let k = 0; k < 3; k++) out.push([pt(i, k), pt(i, k + 1), pt(i + 1, k + 1), pt(i + 1, k)]); }
  return out.map(clip).filter(p => p.length > 2).map(p => { let a = 0, x = 0, y = 0; p.forEach((q, i) => { const n = p[(i + 1) % p.length], c = q[0] * n[1] - n[0] * q[1]; a += c; x += (q[0] + n[0]) * c; y += (q[1] + n[1]) * c; }); return { poly: p, area: Math.abs(a / 2), c: [x / (3 * a), y / (3 * a)] }; }).filter(s => s.area > 0.0012);
}
export function shardGeo(s, w, h, th = 0.004) { const pts = s.poly.map(p => new THREE.Vector2((p[0] - s.c[0]) * w, (p[1] - s.c[1]) * h)); const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), { depth: th, bevelEnabled: false }); g.translate(0, 0, -th / 2); const gi = g.index ? g : (() => { const n = g.attributes.position.count; g.setIndex([...Array(n).keys()]); return g; })(); gi.clearGroups(); return gi; }
