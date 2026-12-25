// Breakable building parts: log walls with cladding, windows, doors, roof pieces, gables. house.js puts them together.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { box, build, TU, TV, rng, cyl } from './geo.js';
import { batch, col } from './core.js';
import { W, R, GR, grp, addChunk, linkChunks, part, mat, frag, splitWood, addPane, voxBox, addVox, defProp, prop, drawProp } from './world.js';
import { wallCell, windowStrips, roofCell } from './cells.js';
export const CW = 0.96, RH = 0.6, FY = 0.45; const I4 = new THREE.Matrix4(), V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = Math.random;
export const WHITE = 0xf3f0e6, BEAD = 0xb4b89b, KASVI = { tupa: ['hirsiS', undefined], kamari: ['hirsimS', 0xb2632a], sini: ['hirsimS', 0x2a6d96], ete: ['hirsimS', 0xcfc6ac], yla: ['hirsimS', 0xa98259] };
// one squared log: bevelled long edges, straight ends so neighbours join
export function course(len, h, z0, z1, c = 0.028) { const pts = [[z0, -h / 2 + c], [z0, h / 2 - c], [z0 + c * 0.8, h / 2], [z1 - c * 0.8, h / 2], [z1, h / 2 - c], [z1, -h / 2 + c], [z1 - c * 0.8, -h / 2], [z0 + c * 0.8, -h / 2]], P = [], N = [], U = [], I = [], x = len / 2; const fn = [[-1, 0], [-1, 0], [0, 1], [0, 1], [1, 0], [1, 0], [0, -1], [0, -1]]; let l = 0; for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, a = pts[i], b = pts[j], o = P.length / 3, d = Math.hypot(a[0] - b[0], a[1] - b[1]); for (const [p, n, t] of [[a, fn[i], 0], [b, fn[j], d]]) for (const s of [-1, 1]) { P.push(s * x, p[1], p[0]); N.push(0, n[1], n[0]); U.push(s * x / TU, i < 5 ? p[1] / TV : (l + t) / TV); } I.push(o, o + 1, o + 2, o + 1, o + 3, o + 2); l += d; }
  for (const s of [-1, 1]) { const o = P.length / 3; for (const p of pts) { P.push(s * x, p[1], p[0]); N.push(s, 0, 0); U.push(p[0] / TU, p[1] / TV); } for (let i = 1; i < 7; i++) s > 0 ? I.push(o, o + i, o + i + 1) : I.push(o, o + i + 1, o + i); }
  const g = build(P, N, U, I); // make sure the winding matches the normals
  const p = g.attributes.position, n = g.attributes.normal, ix = g.index.array, a = V(), b = V(), c2 = V(), m = V(); for (let i = 0; i < ix.length; i += 3) { a.fromBufferAttribute(p, ix[i]); b.fromBufferAttribute(p, ix[i + 1]).sub(a); c2.fromBufferAttribute(p, ix[i + 2]).sub(a); b.cross(c2); m.fromBufferAttribute(n, ix[i]); if (b.dot(m) < 0) { const t = ix[i + 1]; ix[i + 1] = ix[i + 2]; ix[i + 2] = t; } } return g; }
export const T = (g, x, y, z, rx = 0, ry = 0, rz = 0) => g.applyMatrix4(mat(x, y, z, rx, ry, rz));
// the loose pieces of a gable; everything else falls apart into its own strips
function wallRecipe(w, h, inner) {
  return (m, vel, o) => {
    for (let i = 0; i < (o.lite ? 1 : 3); i++) splitWood('puna', Math.min(0.23, w), h, 0.026, m.clone().multiply(mat(-w / 3 + w / 3 * i, h / 2, 0.13)), undefined, vel, { ...o, n: o.lite ? 1 : undefined });
    const n = Math.max(1, Math.round(h / 0.3));
    for (let i = 0; i < n; i++) if (!o.lite || i === 0) splitWood('hirsim', w - 0.02, h / n - 0.02, 0.18, m.clone().multiply(mat(0, h / n * (i + 0.5), 0)), inner, vel, { ...o, n: o.lite ? 1 : 2, spin: 3 });
  };
}
export function wall({ x, z, ry, cols, rows, y0 = FY, outer, inner, back, holes = [], trims }) { // ry turns local +z to the outside
  const base = mat(x, y0, z, 0, ry); const skip = (c, r) => holes.some(h => c >= h.c && c < h.c + (h.cw || 1) && r >= h.r && r < h.r + h.rh);
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!skip(c, r)) wallPiece(base.clone().multiply(mat((c + 0.5) * CW, (r + 0.5) * RH, 0)), CW, RH, typeof outer === 'function' ? outer(r) : outer, inner(r), back?.(r), trims === r);
  for (const h of holes) h.make(base.clone().multiply(mat((h.c + (h.cw || 1) / 2) * CW, h.r * RH, 0)), (h.cw || 1) * CW, h.rh * RH); }
export function wallPiece(m, w, h, outer, inner, back, trim) {
  const f = x => x && [x[0].replace('S', 'W'), x[1], x[2], BEAD], c = inner[1];
  return wallCell(m, w, h, { inner: f(inner), back: f(back), outer, trim, pal: c === 0x2a6d96 ? 5 : c === 0xcfc6ac ? 7 : c ? 6 : 2 });
}

/* ---------- windows ---------- */
const panesOf = (w, h, tr) => { const t = h / 2 - 0.05, b = -h / 2 + 0.05, iw = w - 0.1, l = tr - 0.035, u = tr + 0.035; return [[0, (t + u) / 2, iw - 0.03, t - u - 0.03], [-iw / 4 - 0.01, (l + b) / 2, iw / 2 - 0.06, l - b - 0.03], [iw / 4 + 0.01, (l + b) / 2, iw / 2 - 0.06, l - b - 0.03]]; };
function curtain(w, h, seed) { const r = rng(seed), g = new THREE.PlaneGeometry(1, h, 26, 14), p = g.attributes.position, ph = r() * 6; for (let i = 0; i < p.count; i++) { const u = p.getX(i) + 0.5, t = 0.5 - p.getY(i) / h, k = w * (1 - 0.42 * Math.sin(Math.min(1, t * 1.35) * Math.PI * 0.5) * (0.55 + 0.45 * Math.min(1, t * 1.6))); p.setXYZ(i, u * k, p.getY(i), Math.sin(u * 31 + ph + t * 1.5) * 0.016 * (0.6 + t * 0.6)); } g.computeVertexNormals(); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w * 5, uv.getY(i) * h * 2.4); return g; }
export function windowAt(m, w, h, o = {}) {
  const mc = m.clone().multiply(mat(0, h / 2, 0)), tr = h * 0.13, k = w.toFixed(2) + h.toFixed(2), P = panesOf(w, h, tr), parts = [];
  if (o.curtain !== false) {
    const cloth = (key, x, make) => Object.assign(part('verho', key + k, make, mat(x, 0.02, -0.16)), { cloth: [w * 0.2, h * 0.45, 0.02] });
    const mirror = g => { g.scale(-1, 1, 1); const ix = g.index.array; for (let i = 0; i < ix.length; i += 3) { const t = ix[i]; ix[i] = ix[i + 1]; ix[i + 1] = t; } g.computeVertexNormals(); return g; };
    parts.push(cloth('cu', -w / 2 + 0.03, () => curtain(w * 0.42, h * 0.93, 3)), cloth('cv', w / 2 - 0.03, () => mirror(curtain(w * 0.42, h * 0.93, 8))));
    parts.push(part('puu', 'cr' + k, () => T(cyl(0.012, w + 0.05, 8), 0, 0, 0, 0, 0, Math.PI / 2), mat(0, h * 0.485, -0.17), 0x6a4a32));
  }
  const c = addChunk({
    m: mc, strips: windowStrips(w, h, tr, P, { color: WHITE, inside: 0xe9e6da, up: o.up }), parts, noEdges: 1,
    half: [w / 2 + 0.02, h / 2 + 0.02, 0.05], off: [0, 0, 0.05], kind: 'win', hp: 1.1, panes: [], chip: 0xe8e4d8, dust: 0xd9d4c8, sound: 'wood',
  });
  for (const [x, y, ww, hh] of P) addPane(mc.clone().multiply(mat(x, y, 0.05)), ww, hh, c);
  return c;
}
export const win = (c, r, rh, o) => ({ c, r, rh, make: (m, w, h) => windowAt(m, w, h, { ...o, up: r >= 5 }) });

/* ---------- doors ---------- */
const panelDoor = (w, h, n) => { const a = [T(box(w, h, 0.03, { c: 0.004, grain: 1 }), 0, 0, 0)], st = 0.1; for (const s of [-1, 1]) a.push(T(box(st, h, 0.046, { c: 0.005, grain: 1 }), s * (w / 2 - st / 2), 0, 0)); for (let i = 0; i <= n; i++) a.push(T(box(w - st * 2, 0.1, 0.046, { c: 0.005, grain: 0 }), 0, -h / 2 + 0.05 + (h - 0.1) * i / n, 0)); for (let i = 0; i < n; i++) a.push(T(box(w - st * 2 - 0.08, (h - 0.1) / n - 0.18, 0.042, { c: 0.012, grain: 1 }), 0, -h / 2 + 0.05 + (h - 0.1) * (i + 0.5) / n, 0)); return mergeGeometries(a); };
export const doors = [];
export function doorAt({ leaves, leafH, color, panels, transom, open = 0, trimCol = WHITE }) { return (m, w, h) => { const fr = 0.07, parts = [], k = w.toFixed(2) + h.toFixed(2) + leafH; const make = () => { const a = []; for (const s of [-1, 1]) { a.push(T(box(fr, h, 0.27, { c: 0.005, grain: 1 }), s * (w / 2 - fr / 2), h / 2, 0)); for (const z of [-0.135, 0.16]) a.push(T(box(0.13, h + 0.1, 0.03, { c: 0.006, grain: 1 }), s * (w / 2 + 0.02), h / 2 + 0.03, z)); } for (const z of [-0.135, 0.16]) a.push(T(box(w + 0.24, 0.13, 0.034, { c: 0.006 }), 0, h + 0.03, z)); a.push(T(box(w, 0.06, 0.27, { c: 0.005 }), 0, h - 0.03, 0)); a.push(T(box(w - fr * 2, 0.07, 0.2, { c: 0.005 }), 0, leafH + 0.045, 0)); if (!transom) a.push(T(box(w - fr * 2, h - leafH - 0.1, 0.12, { c: 0.004 }), 0, (h + leafH) / 2 + 0.02, 0)); else for (let i = 1; i < 3; i++) a.push(T(box(0.035, h - leafH - 0.1, 0.05, { c: 0.004, grain: 1 }), -w / 2 + w * i / 3, (h + leafH) / 2 + 0.02, 0.04)); return mergeGeometries(a); }; parts.push(part('maali', 'df' + k + (transom ? 1 : 0), make, I4, trimCol));
    const recipe = (M, vel, f) => { for (const s of [-1, 1]) splitWood('maali', 0.13, h, 0.06, M.clone().multiply(mat(s * w / 2, h / 2, 0.1)), trimCol, vel, f); splitWood('maali', w, 0.13, 0.06, M.clone().multiply(mat(0, h, 0.1)), trimCol, vel, f); };
    const top = addChunk({ m, parts, half: [w / 2, (h - leafH) / 2, 0.08], off: [0, (h + leafH) / 2, 0], kind: 'win', hp: 1.6, panes: [], recipe, chip: 0xe8e4d8 }); const side = []; for (const s of [-1, 1]) side.push(addChunk({ m: m.clone().multiply(mat(s * (w / 2 - fr / 2), leafH / 2, 0)), parts: [], half: [fr / 2, leafH / 2, 0.12], kind: 'win', hp: 1.2, recipe: () => { } }));
    if (transom) for (let i = 0; i < 3; i++) addPane(m.clone().multiply(mat(-w / 2 + w * (i + 0.5) / 3, (h + leafH) / 2 + 0.03, 0.04)), w / 3 - 0.04, h - leafH - 0.12, top);
    const lw = (w - fr * 2) / leaves, name = `ovi${lw.toFixed(2)}_${leafH}_${color}`; defProp(name, b => { b.geo('maali', color, 'pd' + lw.toFixed(2) + leafH + panels, () => panelDoor(lw - 0.012, leafH - 0.02, panels), [lw / 2 - 0.01, leafH / 2 - 0.012, 0.022], lw / 2, leafH / 2 + 0.005, 0, 0, 0, 0, { br: 'wood' }); b.geo('rauta', 0x2b2724, 'kahva', () => mergeGeometries([T(cyl(0.012, 0.14, 8), 0, 0, 0.05), T(cyl(0.009, 0.1, 8), 0, 0.05, 0, Math.PI / 2), T(cyl(0.009, 0.1, 8), 0, -0.05, 0, Math.PI / 2), T(cyl(0.012, 0.14, 8), 0, 0, -0.05)]), [0.02, 0.07, 0.05], lw - 0.09, leafH * 0.48, 0, 0, 0, 0, { ghost: 1 }); }, { hp: 34, imp: 60, sound: 'wood', fixed: 1, chip: color });
    for (let i = 0; i < leaves; i++) { const L = i === 0 ? mat(-w / 2 + fr, 0, 0) : mat(w / 2 - fr, 0, 0, 0, Math.PI), wm = m.clone().multiply(L), p = V().setFromMatrixPosition(wm), y0 = new THREE.Euler().setFromRotationMatrix(wm, 'YXZ').y; const e = prop(name, p.x, p.y, p.z, y0); e.door = { p, y0, a: open * (i ? -1 : 1), t: open * (i ? -1 : 1), dir: i ? -1 : 1, open0: open * (i ? -1 : 1) }; doors.push(e); }
  }; }
export function updateDoors(dt) { for (const e of doors) { const d = e.door; if (!e.alive || !e.fixed || (Math.abs(d.a - d.t) < 1e-3 && d.set)) continue; d.a += (d.t - d.a) * Math.min(1, dt * 6); d.set = Math.abs(d.a - d.t) < 1e-3; const q = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), d.y0 + d.a); e.body.setTranslation(d.p, true); e.body.setRotation(q, true); const m = mat(d.p.x, d.p.y, d.p.z, 0, d.y0 + d.a); drawProp(e, m); } }
export function resetDoors() { for (const e of doors) { e.door.a = e.door.t = e.door.open0; e.door.set = false; } }

/* ---------- roof ---------- */
export const roofPiece = roofCell;
export function gablePiece(m, w, hL, hR, inner) { // sloping top from hL (left) to hR (right)
  const key = `ga${w.toFixed(2)}_${hL.toFixed(2)}_${hR.toFixed(2)}`, ext = (z0, z1) => { const g = new THREE.ExtrudeGeometry(new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, hR], [-w / 2, hL]].map(p => new THREE.Vector2(...p))), { depth: z1 - z0, bevelEnabled: false }); g.translate(0, 0, z0); const u = g.attributes.uv, p = g.attributes.position; for (let i = 0; i < u.count; i++) u.setXY(i, p.getY(i) / TU, p.getX(i) / TV); g.setIndex([...Array(p.count).keys()]); g.clearGroups(); return g; };
  const outerG = () => { const a = [ext(0.1, 0.126)], n = Math.round(w / 0.24); for (let i = 0; i < n; i++) { const x = -w / 2 + 0.24 * (i + 0.5), h = hL + (hR - hL) * (x / w + 0.5); if (h > 0.05) a.push(T(box(0.055, h, 0.028, { c: 0.004, grain: 1 }), x, h / 2, 0.139)); } return mergeGeometries(a); }; const h = Math.max(hL, hR), a = V(-w / 2 + 0.02, 0.01, -0.1).applyMatrix4(m), b = V(w / 2 - 0.02, (hL + hR) / 2, 0.1).applyMatrix4(m);
  return addChunk({ m, parts: [part('punaS', key + 'o', outerG, I4), part('hirsimS', key + 'i', () => ext(-0.1, 0.1), I4, inner)], half: [w / 2, Math.max(0.05, (hL + hR) / 4), 0.13], off: [0, (hL + hR) / 4, 0], kind: 'wall', hp: 1.6, pal: 6, vox: voxBox(a.clone().min(b), a.clone().max(b), 6), recipe: wallRecipe(w, Math.max(0.3, (hL + hR) / 2), inner), chip: 0xb0452e }); }
