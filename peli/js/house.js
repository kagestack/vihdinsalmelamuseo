// The house: rooms, walls on a 0.96 x 0.6 m grid, floors, ceilings and roof. The pieces themselves are in walls.js.
import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three';
import { box, rng } from './geo.js';
import { batch, col } from './core.js';
import { W, R, GR, grp, addChunk, linkChunks, part, mat, frag, splitWood, voxBox } from './world.js';
import { CW, RH, FY, WHITE, BEAD, KASVI, T, course, wall, wallPiece, win, windowAt, doorAt, roofPiece, gablePiece } from './walls.js';
export { CW, RH, FY } from './walls.js'; export { doors, updateDoors, resetDoors } from './walls.js';
const I4 = new THREE.Matrix4(), V = (x, y, z) => new THREE.Vector3(x, y, z), rnd = Math.random;
export const ROOM = { tupa: { x0: -9.48, x1: -1.08, z0: -4.2, z1: 4.2 }, sini: { x0: -0.84, x1: 4.68, z0: 0.12, z1: 4.2 }, kamari: { x0: -0.84, x1: 4.68, z0: -4.2, z1: -0.12 }, eteinen: { x0: 0.12, x1: 4.68, z0: 4.44, z1: 8.04 } };

/* ---------- everything ---------- */
export function buildHouse(G) { W.G = G; const PI = Math.PI;
  // stone foundation and ground floor stay put
  const st = (x, y, z, hx, hy, hz, ry = 0) => W.phys.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(x, y, z).setRotation(new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), ry)).setCollisionGroups(grp(GR.STATIC, 0xffff & ~GR.CAR)).setFriction(0.8));
  // the car gets a gentle ramp instead of the stone edge
  const ramp = (x0, x1, z0, z1, e = 1.7) => { const P = []; for (const [y, d] of [[FY, 0], [-0.05, e]]) for (const x of [x0 - d, x1 + d]) for (const z of [z0 - d, z1 + d]) P.push(x, y, z); W.phys.createCollider(R.ColliderDesc.convexHull(new Float32Array(P)).setCollisionGroups(grp(GR.STATIC, GR.CAR)).setFriction(0.9)); }; ramp(-9.7, 4.9, -4.42, 4.42); ramp(-0.1, 4.9, 4, 8.24);
  st(-2.4, 0.2, 0, 7.32, 0.25, 4.44); st(2.4, 0.2, 6.24, 2.52, 0.25, 2.04); voxBox(V(-9.6, -0.1, -4.4), V(4.8, 0.4, 4.4), 3); voxBox(V(0, -0.1, 4.4), V(4.8, 0.4, 8.2), 3);
  const r = rng(12), stones = []; const row = (x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0); let t = 0; while (t < L) { const w = 0.35 + r() * 0.55, u = Math.min(1, (t + w / 2) / L), g = new THREE.IcosahedronGeometry(1, 2), p = g.attributes.position; for (let i = 0; i < p.count; i++) { const a = V().fromBufferAttribute(p, i), s = Math.pow(Math.abs(a.x) ** 4 + Math.abs(a.y) ** 4 + Math.abs(a.z) ** 4, -0.25), n = 1 + 0.05 * Math.sin(a.x * 7 + t) + 0.05 * Math.sin(a.y * 9 + t * 3); p.setXYZ(i, a.x * s * n * w * 0.53, a.y * s * n * 0.27, a.z * s * n * 0.2); } const g2 = mergeVert(g); g2.applyMatrix4(mat(x0 + (x1 - x0) * u, 0.17, z0 + (z1 - z0) * u, 0, Math.atan2(-(z1 - z0), x1 - x0))); const q = g2.attributes.position, uv = new Float32Array(q.count * 2); for (let i = 0; i < q.count; i++) { uv[i * 2] = (q.getX(i) + q.getZ(i)) * 1.1; uv[i * 2 + 1] = q.getY(i) * 1.1 + t; } g2.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); stones.push(g2); t += w; } };
  row(-9.72, 4.32, -0.05, 4.32); row(-0.02, 4.32, -0.02, 8.2); row(0, 8.18, 4.85, 8.18); row(4.84, 8.2, 4.84, -4.3); row(4.8, -4.34, -9.7, -4.34); row(-9.64, -4.3, -9.64, 4.3);
  batch('kivi', W.scene).put(batch('kivi', W.scene).geo('perus', () => mergeGeometries(stones)), I4);
  const floor = (n, x0, z0, x1, z1, c) => { const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-PI / 2), p = g.attributes.position, u = g.attributes.uv; g.translate((x0 + x1) / 2, FY + 0.002, (z0 + z1) / 2); for (let i = 0; i < p.count; i++) u.setXY(i, p.getZ(i) / 1.9, p.getX(i) / 1.9); const m = batch('lattia', W.scene); m.put(m.geo(n, () => g), I4, col(c)); };
  floor('f1', -9.6, -4.32, -0.96, 4.32, 0xffffff); floor('f2', -0.96, 0, 4.8, 4.32, 0xd8b18c); floor('f3', -0.96, -4.32, 4.8, 0, 0xcf9468); floor('f4', 0, 4.32, 4.8, 8.16, 0xe4d6c0);
  // walls. rows 0-4 ground floor, 5-8 upstairs
  const tupa = i => i === 0 ? [...KASVI.tupa, 0.6] : i === 1 ? [...KASVI.tupa, 0.38] : i < 5 ? KASVI.tupa : KASVI.yla, up = s => i => i < 5 ? KASVI[s] : KASVI.yla;
  // front, split at the porch
  wall({ x: -9.6, z: 4.32, ry: 0, cols: 9, rows: 9, outer: true, inner: tupa, trims: 5, holes: [win(1, 1, 3), win(4, 1, 3), win(7, 1, 3), win(1, 6, 2), win(4, 6, 2), win(7, 6, 2)] });
  wall({ x: -0.96, z: 4.32, ry: 0, cols: 1, rows: 9, outer: true, inner: up('sini'), trims: 5 });
  const intoHouse = { c: 1, r: 0, rh: 4, make: doorAt({ leaves: 1, leafH: 2.05, color: 0xe6e2d4, panels: 3, open: 1.35 }) };
  wall({ x: 0, z: 4.32, ry: 0, cols: 5, rows: 9, outer: false, inner: up('sini'), back: () => KASVI.ete, holes: [intoHouse] });
  // back, sides
  wall({ x: 4.8, z: -4.32, ry: PI, cols: 6, rows: 9, outer: true, inner: up('kamari'), trims: 5, holes: [win(2, 1, 3), win(4, 1, 3), win(2, 6, 2), win(4, 6, 2)] });
  wall({ x: -0.96, z: -4.32, ry: PI, cols: 9, rows: 9, outer: true, inner: tupa, trims: 5, holes: [win(2, 1, 3), win(6, 1, 3), win(2, 6, 2), win(6, 6, 2)] });
  wall({ x: -9.6, z: -4.32, ry: -PI / 2, cols: 9, rows: 9, outer: true, inner: tupa, trims: 5, holes: [win(2, 1, 3), win(6, 1, 3), win(2, 6, 2), win(6, 6, 2)] });
  wall({ x: 4.8, z: 4.32, ry: PI / 2, cols: 4, rows: 9, outer: true, inner: up('sini'), trims: 5, holes: [win(1, 1, 3), win(1, 6, 2)] });
  wall({ x: 4.8, z: 0, ry: PI / 2, cols: 4, rows: 9, outer: true, inner: up('kamari'), trims: 5, holes: [win(2, 1, 3), win(2, 6, 2)] });
  for (const [z, k] of [[0.24, 'sini'], [-4.08, 'kamari']]) for (let r = 0; r < 9; r++) wallPiece(mat(4.8, FY + (r + 0.5) * RH, z, 0, PI / 2), 0.48, RH, true, up(k)(r), null, r === 5);
  // porch
  wall({ x: 0, z: 8.16, ry: 0, cols: 5, rows: 8, outer: true, inner: () => KASVI.ete, holes: [{ c: 0, cw: 2, r: 0, rh: 4, make: doorAt({ leaves: 2, leafH: 2.05, color: 0x4f86ad, panels: 3, transom: true }) }, win(3, 1, 3, { curtain: false }), win(1, 5, 2, { curtain: false }), win(3, 5, 2, { curtain: false })] });
  wall({ x: 0, z: 4.32, ry: -PI / 2, cols: 4, rows: 8, outer: true, inner: () => KASVI.ete, holes: [win(2, 1, 3), win(2, 5, 2, { curtain: false })] });
  wall({ x: 4.8, z: 8.16, ry: PI / 2, cols: 4, rows: 8, outer: true, inner: () => KASVI.ete, holes: [win(1, 5, 2, { curtain: false })] });
  // partitions
  const brownDoor = o => doorAt({ leaves: 1, leafH: 2.05, color: 0x7a3322, panels: 4, open: o, trimCol: 0x6b3a28 });
  wall({ x: -0.96, z: 4.32, ry: PI / 2, cols: 4, rows: 5, outer: false, inner: tupa, back: () => KASVI.sini, holes: [{ c: 1, r: 0, rh: 4, make: brownDoor(-1.4) }] }); wall({ x: -0.96, z: 0.48, ry: PI / 2, cols: 1, rows: 5, inner: tupa, back: () => KASVI.kamari, outer: false });
  wall({ x: -0.96, z: -0.48, ry: PI / 2, cols: 4, rows: 5, outer: false, inner: tupa, back: () => KASVI.kamari });
  wall({ x: -0.96, z: 0, ry: 0, cols: 6, rows: 5, outer: false, inner: () => KASVI.kamari, back: () => KASVI.sini, holes: [{ c: 2, r: 0, rh: 4, make: doorAt({ leaves: 1, leafH: 2.05, color: 0xe9e6da, panels: 3, open: 1.2 }) }] });
  // corner boards
  for (const [x, z, n, c] of [[-9.65, 4.37, 9, 0], [-9.65, -4.37, 9, 0], [4.85, -4.37, 9, 0], [-0.05, 8.21, 8, 1], [4.85, 8.21, 8, 1]]) for (let i = 0; i < n; i++) addChunk({ m: mat(x, FY + (i + 0.5) * RH, z), parts: [part(c ? 'maaliS' : 'punaS', 'kul' + c, () => box(0.27, RH, 0.27, { c: 0, grain: 1 }), I4, c ? WHITE : undefined)], half: [0.135, RH / 2, 0.135], kind: 'post', hp: 1.2, pal: c ? 4 : 1, vox: voxBox(V(x - 0.1, FY + i * RH + 0.02, z - 0.1), V(x + 0.1, FY + (i + 1) * RH - 0.02, z + 0.1), c ? 4 : 1), chip: c ? 0xe8e4d8 : 0xb0452e, recipe: (M, v, f) => { splitWood(c ? 'maali' : 'puna', 0.3, RH, 0.03, M.clone().multiply(mat(0, 0, 0.14)), c ? WHITE : undefined, v, f); if (!f.lite) splitWood('hirsi', 0.2, RH, 0.2, M, undefined, v, f); } });
  // ceilings with exposed beams (their top is the floor upstairs)
  const ceil = (x0, z0, cx, cz, tint, beam) => { for (let i = 0; i < cx; i++) for (let j = 0; j < cz; j++) { const m = mat(x0 + (i + 0.5) * CW, 3.6, z0 + (j + 0.5) * CW), k = beam ? 'b' : 'n'; const geo = () => { const a = []; for (let q = 0; q < 4; q++) a.push(T(box(0.238, 0.03, CW, { c: 0.004, grain: 2 }), -CW / 2 + 0.24 * (q + 0.5), -0.135, 0)); a.push(T(box(CW, 0.03, CW, { c: 0, grain: 0 }), 0, 0.13, 0)); return mergeGeometries(a); }; const parts = [part('hirsim', 'ce' + k, geo, I4, tint)]; if (beam) parts.push(part('hirsiS', 'pa', () => course(CW, 0.24, -0.085, 0.085, 0.02), mat(0, -0.27, 0), 0x9c8472));
      addChunk({ m, parts, half: [CW / 2, 0.14, CW / 2], kind: 'ceil', hp: 1.4, pal: beam ? 8 : 6, vox: voxBox(V(m.elements[12] - 0.45, 3.5, m.elements[14] - 0.45), V(m.elements[12] + 0.45, 3.7, m.elements[14] + 0.45), beam ? 8 : 6), chip: 0x6b4a34, recipe: (M, v, f) => { for (let q = 0; q < (f.lite ? 1 : 3); q++) splitWood('hirsim', 0.23, 0.03, CW, M.clone().multiply(mat(-0.3 + q * 0.3, -0.12, 0)), tint, v, { ...f, n: f.lite ? 1 : 2 }); if (beam) splitWood('hirsi', CW, 0.23, 0.17, M.clone().multiply(mat(0, -0.25, 0)), 0x9c8472, v, { ...f, n: f.lite ? 1 : 2, spin: 2 }); } }); } };
  ceil(-9.6, -4.32, 9, 9, 0x6e5a4a, true); ceil(-0.96, -4.32, 6, 9, 0xa06a42, false); ceil(0, 4.32, 5, 4, 0xd9cfb6, false);
  // main roof: ridge along x
  const s = 0.51, eY = FY + 9 * RH, half = 4.32, ov = 0.52, an = Math.atan(s), Lh = half + ov, n = 5, sl = Lh / Math.cos(an) / n;
  for (let i = -1; i < 16; i++) for (const d of [1, -1]) for (let j = 0; j < n; j++) { const t = (j + 0.5) / n * Lh, y = eY + (half - t) * s + 0.13; roofPiece(mat(-9.6 + (i + 0.5) * CW, y, d * t, 0, d > 0 ? 0 : PI).multiply(mat(0, 0, 0, an)), CW, sl); }
  for (const [x, ry] of [[-9.6, -PI / 2], [4.8, PI / 2]]) for (let c = 0; c < 9; c++) { const a = (c - 4.5) * CW, h = u => (half - Math.abs(u)) * s; if (c === 4) { gablePiece(mat(x, eY, 0, 0, ry).multiply(mat(-CW / 4, 0, 0)), CW / 2, h(CW / 2), h(0), 0xa98259); gablePiece(mat(x, eY, 0, 0, ry).multiply(mat(CW / 4, 0, 0)), CW / 2, h(0), h(CW / 2), 0xa98259); } else gablePiece(mat(x, eY, 0, 0, ry).multiply(mat(a + CW / 2, 0, 0)), CW, h(a), h(a + CW), 0xa98259); }
  // porch roof: ridge along z
  const pY = FY + 8 * RH, ph = 2.4, ps = 0.36, pa = Math.atan(ps), pl = (ph + 0.42) / Math.cos(pa) / 3; for (let j = 0; j < 5; j++) for (const d of [1, -1]) for (let i = 0; i < 3; i++) { const t = (i + 0.5) / 3 * (ph + 0.42), y = pY + (ph - t) * ps + 0.13; if (j === 0 && i === 0) continue; roofPiece(mat(2.4 + d * t, y, 4.32 + (j + 0.5) * CW - (j === 0 ? 0 : 0) + 0.0, 0, d > 0 ? PI / 2 : -PI / 2).multiply(mat(0, 0, 0, pa)), CW, pl); }
  for (let c = 0; c < 5; c++) { const a = (c - 2.5) * CW, h = u => (ph - Math.abs(u)) * ps; if (c === 2) { gablePiece(mat(2.4 - CW / 4, pY, 8.16), CW / 2, h(CW / 2), h(0), 0xa98259); gablePiece(mat(2.4 + CW / 4, pY, 8.16), CW / 2, h(0), h(CW / 2), 0xa98259); } else gablePiece(mat(2.4 + a + CW / 2, pY, 8.16), CW, h(a), h(a + CW), 0xa98259); }
  // ridge caps are part of the look only; chimney
  const chim = (x, z, y) => addChunk({ m: mat(x, y, z), parts: [part('rappaus', 'piippu', () => mergeGeometries([box(0.62, 1.5, 0.62, { c: 0.015, tu: 1.2, tv: 1.2 }), T(box(0.74, 0.1, 0.74, { c: 0.01, tu: 1, tv: 1 }), 0, 0.7, 0)]), I4, 0xe8e2d6), part('metalli', 'hattu', () => T(box(0.8, 0.02, 0.8, { c: 0.004 }), 0, 0.86, 0), I4, 0x8d9296)], half: [0.31, 0.75, 0.31], kind: 'roof', hp: 2.5, sound: 'tile', dust: 0xd8d2c6, chip: 0xd0c8ba, recipe: (M, v, f) => { for (let i = 0; i < 8; i++) frag('rappaus', 'pk' + i % 2, () => box(0.3, 0.32, 0.28, { c: 0.03, tu: 1, tv: 1 }), M.clone().multiply(mat((i & 1 ? 1 : -1) * 0.15, -0.55 + (i >> 1) * 0.36, 0)), 0xd9cfc0, [0.15, 0.16, 0.14], { vel: v, density: 1500 }); } }); chim(-3.4, 0.2, 8.35); chim(2.2, -0.4, 8.2);
  linkChunks(); }
const mergeVert = g => { g.deleteAttribute('uv'); g.deleteAttribute('normal'); const m = mergeVertices(g, 1e-4); m.computeVertexNormals(); return m; };
