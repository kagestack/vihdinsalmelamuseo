// Ground tiles: a quadtree of meshes that get coarser with distance, and height fields for the physics around the car and the player.
import * as THREE from 'three';
import { W, R, GR, grp } from './world.js';
import { groundAt, HEAD, FAR, LAKE } from './land.js';

const N = 64, S0 = 64, LEVELS = 6, ROW = N + 3; // cells and metres of the finest tile; samples per row with a rim for normals
const SPLIT = 0.62, X0 = HEAD.x0, Z0 = HEAD.z0, X1 = 1100, Z1 = 2100;
export const terrain = { group: new THREE.Group(), material: null, tiles: 0, ms: 0 };

/* ---------- height samples, shared by meshes and physics ---------- */
const cache = new Map();
function samples(level, i, j) {
  const key = level * 1e8 + (i + 1000) * 1e4 + (j + 1000); let s = cache.get(key);
  if (s) { cache.delete(key); cache.set(key, s); return s; }
  const d = 2 ** level, x0 = X0 + i * S0 * d, z0 = Z0 + j * S0 * d; s = new Float32Array(ROW * ROW);
  for (let b = 0, k = 0; b < ROW; b++) for (let a = 0; a < ROW; a++, k++) s[k] = groundAt(x0 + (a - 1) * d, z0 + (b - 1) * d);
  cache.set(key, s); if (cache.size > 90) cache.delete(cache.keys().next().value);
  return s;
}

/* ---------- meshes ---------- */
const V1 = N + 1, COUNT = V1 * V1 + 4 * V1;
const rim = []; // grid vertices along the four sides, for the skirts that hide cracks
for (let k = 0; k <= N; k++) rim.push(k); for (let k = 0; k <= N; k++) rim.push(k * V1 + N); for (let k = 0; k <= N; k++) rim.push(N * V1 + N - k); for (let k = 0; k <= N; k++) rim.push((N - k) * V1);
const index = (() => {
  const I = []; for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const a = j * V1 + i; I.push(a, a + V1, a + V1 + 1, a, a + V1 + 1, a + 1); }
  for (let s = 0; s < 4; s++) for (let k = 0; k < N; k++) { const o = s * V1 + k, a = rim[o], b = rim[o + 1], c = V1 * V1 + o; I.push(a, b, c, b, c + 1, c); }
  return new THREE.BufferAttribute(new Uint16Array(I), 1);
})();
const spare = [];
function mesh(level, i, j) {
  const t0 = performance.now(), d = 2 ** level, s = samples(level, i, j); let m = spare.pop();
  if (!m) {
    const g = new THREE.BufferGeometry(); g.setIndex(index); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(COUNT * 3), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int16Array(COUNT * 4), 4, true)); g.setAttribute('coarse', new THREE.BufferAttribute(new Float32Array(COUNT * 2), 2)); // step to the next coarser tile, distance where it is complete
    g.boundingSphere = new THREE.Sphere(); m = new THREE.Mesh(g, terrain.material); m.receiveShadow = true; m.matrixAutoUpdate = false;
  }
  const P = m.geometry.attributes.position.array, Q = m.geometry.attributes.normal.array, C = m.geometry.attributes.coarse.array; let lo = 1e9, hi = -1e9;
  const at = (a, b) => s[(b + 1) * ROW + a + 1], melt = level === LEVELS - 1 ? 1e9 : SPLIT * S0 * d * 2;
  for (let b = 0, k = 0; b <= N; b++) for (let a = 0; a <= N; a++, k++) {
    const h = at(a, b), nx = at(a - 1, b) - at(a + 1, b), nz = at(a, b - 1) - at(a, b + 1), l = 32767 / Math.hypot(nx, 2 * d, nz);
    P[k * 3] = a * d; P[k * 3 + 1] = h; P[k * 3 + 2] = b * d; Q[k * 4] = nx * l; Q[k * 4 + 1] = 2 * d * l; Q[k * 4 + 2] = nz * l; if (h < lo) lo = h; if (h > hi) hi = h;
    const oa = a & 1, ob = b & 1; C[k * 2 + 1] = melt; C[k * 2] = (oa && ob ? (at(a - 1, b - 1) + at(a + 1, b + 1)) / 2 : oa ? (at(a - 1, b) + at(a + 1, b)) / 2 : ob ? (at(a, b - 1) + at(a, b + 1)) / 2 : h) - h;
  }
  rim.forEach((v, o) => { const k = V1 * V1 + o, drop = 0.4 * d + 0.2; for (let c = 0; c < 3; c++) { P[k * 3 + c] = P[v * 3 + c]; Q[k * 4 + c] = Q[v * 4 + c]; } P[k * 3 + 1] -= drop; C[k * 2] = C[v * 2]; C[k * 2 + 1] = melt; });
  for (const n of ['position', 'normal', 'coarse']) m.geometry.attributes[n].needsUpdate = true;
  const w = N * d / 2; m.geometry.boundingSphere.center.set(w, (lo + hi) / 2, w); m.geometry.boundingSphere.radius = Math.hypot(w, w, (hi - lo) / 2 + d);
  m.position.set(X0 + i * S0 * d, 0, Z0 + j * S0 * d); m.updateMatrix(); m.matrixWorldNeedsUpdate = true;
  terrain.group.add(m); terrain.ms = Math.max(terrain.ms, performance.now() - t0); return m;
}

const live = new Map(), SIDE = S0 * 2 ** (LEVELS - 1);
/** Choose the tiles for this camera and build at most `budget` new ones; a coarse tile stays until its children are there. */
export function updateTerrain(cam, budget = 1) {
  const cx = cam.position.x, cz = cam.position.z, up = Math.max(0, cam.position.y - groundAt(cx, cz) - 20), used = new Set(), shown = new Set();
  const get = (l, i, j, must) => {
    const key = l * 1e8 + i * 1e4 + j; let m = live.get(key);
    if (!m && (must || budget > 0)) { budget--; live.set(key, m = mesh(l, i, j)); }
    if (m) used.add(key); return m;
  };
  const kids = (l, i, j) => [[l - 1, i * 2, j * 2], [l - 1, i * 2 + 1, j * 2], [l - 1, i * 2, j * 2 + 1], [l - 1, i * 2 + 1, j * 2 + 1]];
  const visit = (l, i, j) => { // meshes that cover this square, or null
    const s = S0 * 2 ** l, x = X0 + i * s, z = Z0 + j * s; if (x >= X1 || z >= Z1) return [];
    const dx = Math.max(x - cx, 0, cx - x - s), dz = Math.max(z - cz, 0, cz - z - s);
    if (l > 0 && Math.hypot(dx, dz, up) < SPLIT * s) {
      const parts = kids(l, i, j).map(k => visit(...k)); if (parts.every(Boolean)) return parts.flat();
    }
    let m = get(l, i, j, l === LEVELS - 1); if (m) return [m];
    if (l > 0) { const parts = kids(l, i, j).map(k => live.has(k[0] * 1e8 + k[1] * 1e4 + k[2]) ? get(...k) : null); if (parts.every(Boolean)) return parts; }
    return null;
  };
  for (let j = 0; Z0 + j * SIDE < Z1; j++) for (let i = 0; X0 + i * SIDE < X1; i++) visit(LEVELS - 1, i, j).forEach(m => shown.add(m));
  for (const [k, m] of live) { m.visible = shown.has(m); if (!used.has(k)) { live.delete(k); terrain.group.remove(m); spare.push(m); } }
  terrain.tiles = shown.size; return budget;
}
/** Build everything the camera needs right away. */
export function settleTerrain(cam) { for (let k = 0; k < 9 && updateTerrain(cam, 60) < 60; k++); }

/* ---------- hills beyond the map ---------- */
export function farHills() {
  const { x0, z0, step, n, h } = FAR, P = [], I = [], id = new Int32Array(n * n).fill(-1), inside = (x, z) => x > X0 && x < X1 && z > Z0 && z < Z1;
  const put = (a, b) => { const k = b * n + a; if (id[k] < 0) { const x = x0 + a * step, z = z0 + b * step, y = h[k]; id[k] = P.length / 3; P.push(x, y < LAKE + 1.2 ? LAKE - 0.4 : y - 2, z); } return id[k]; };
  for (let b = 0; b < n - 1; b++) for (let a = 0; a < n - 1; a++) {
    const x = x0 + a * step, z = z0 + b * step; if (inside(x + 10, z + 10) && inside(x + step - 10, z + step - 10)) continue;
    const p = put(a, b), q = put(a + 1, b), r = put(a, b + 1), s = put(a + 1, b + 1); I.push(p, r, s, p, s, q);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setIndex(I); g.computeVertexNormals(); return g;
}

/* ---------- physics ---------- */
const fields = new Map(), GROUND = grp(GR.STATIC, 0xffff);
/** Keep height fields under the given points [{x, z, r}]; tiles overlap by a cell so that no ray falls between them. */
export function updateFields(points) {
  const need = new Set();
  for (const p of points) for (let j = Math.floor((p.z - p.r - Z0) / S0); j <= Math.floor((p.z + p.r - Z0) / S0); j++) for (let i = Math.floor((p.x - p.r - X0) / S0); i <= Math.floor((p.x + p.r - X0) / S0); i++) need.add(i * 1000 + j);
  for (const [k, c] of fields) if (!need.has(k) && !points.some(p => Math.abs(p.x - c.x) < p.r + S0 && Math.abs(p.z - c.z) < p.r + S0)) { W.phys.removeCollider(c.c, false); fields.delete(k); }
  for (const k of need) if (!fields.has(k)) {
    const i = Math.floor(k / 1000), j = k - i * 1000, s = samples(0, i, j), n = N + 1, H = new Float32Array((n + 1) * (n + 1));
    for (let a = 0; a <= n; a++) for (let b = 0; b <= n; b++) H[a * (n + 1) + b] = s[(b + 1) * ROW + a + 1];
    const x = X0 + i * S0 + n / 2, z = Z0 + j * S0 + n / 2;
    const c = W.phys.createCollider(R.ColliderDesc.heightfield(n, n, H, { x: n, y: 1, z: n }, R.HeightFieldFlags?.FIX_INTERNAL_EDGES).setTranslation(x, 0, z).setFriction(0.9).setCollisionGroups(GROUND)); fields.set(k, { c, x, z });
  }
  return fields.size;
}
