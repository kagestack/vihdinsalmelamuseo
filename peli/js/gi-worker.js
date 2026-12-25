// Bounced daylight for the house. The walls live in a coarse voxel grid; from every probe we shoot rays,
// see the sky through windows and holes, and pick up sunlight reflected from lit surfaces (two bounces).
let G, occ, pal, sun, sunE, P, dirs, prev = null, job = 0;
const PI = Math.PI;
function sky(x, y, z, o) { // must match skyRadiance() in core.js
  const t = Math.pow(Math.max(y, 0), 0.45), s = Math.max(0, x * sun[0] + y * sun[1] + z * sun[2]), h = Math.pow(s, 6) * 0.9;
  o[0] = 1.55 * (1 - t) + 0.34 * t + h * 1.1; o[1] = 1.62 * (1 - t) + 0.66 * t + h; o[2] = 1.62 * (1 - t) + 1.42 * t + h * 0.8; }
onmessage = e => { const m = e.data; if (m.init) { ({ G, sun, sunE, pal } = m.init); occ = m.init.occ; P = { x: Math.floor(G.nx / 2), y: Math.floor(G.ny / 2), z: Math.floor(G.nz / 2) }; const n = m.init.rays, g = PI * (3 - Math.sqrt(5)); dirs = []; for (let i = 0; i < n; i++) { const y = 1 - 2 * (i + 0.5) / n, r = Math.sqrt(1 - y * y); dirs.push([Math.cos(g * i) * r, y, Math.sin(g * i) * r]); } prev = null; }
  if (m.clear) for (const i of m.clear) occ[i] = 0;
  if (m.occ) { occ = m.occ; prev = null; }
  const id = ++job; setTimeout(() => { if (id === job) run(id, m.fast); }, m.init ? 0 : 30); };
const at = (i, j, k) => i + G.nx * (j + G.ny * k);
function sunlit(i, j, k) { // march from the centre of an empty voxel towards the sun
  let x = i + 0.5, y = j + 0.5, z = k + 0.5; const s = 0.5; for (let n = 0; n < 160; n++) { x += sun[0] * s; y += sun[1] * s; z += sun[2] * s; const a = x | 0, b = y | 0, c = z | 0; if (x < 0 || z < 0 || y >= G.ny || a >= G.nx || c >= G.nz) return 1; if (occ[at(a, b, c)]) return 0; } return 1; }
function run() {
  const N = P.x * P.y * P.z, t0 = performance.now(), v = G.v, vy = G.vy, iy = 1 / vy, iv = 1 / v, nf = G.nx * G.ny * G.nz * 6; let field = prev; const o = [0, 0, 0];
  for (let pass = 0; pass < (prev ? 2 : 3); pass++) {
    const out = new Float32Array(N * 8), rad = new Float32Array(nf * 3), done = new Uint8Array(nf), solid = new Uint8Array(N);
    const surf = (i, j, k, f) => { // radiance leaving face f of voxel i,j,k
      const q = at(i, j, k) * 6 + f; if (done[q]) return q; done[q] = 1; const ax = f >> 1, s = f & 1 ? 1 : -1, a = i + (ax === 0 ? s : 0), b = j + (ax === 1 ? s : 0), c = k + (ax === 2 ? s : 0), al = pal[occ[at(i, j, k)]]; const nx = ax === 0 ? s : 0, ny = ax === 1 ? s : 0, nz = ax === 2 ? s : 0; const cs = nx * sun[0] + ny * sun[1] + nz * sun[2]; let E = 0;
      const inside = a >= 0 && b >= 0 && c >= 0 && a < G.nx && b < G.ny && c < G.nz; if (cs > 0 && (!inside || sunlit(a, b, c))) E = cs; let r = E * sunE[0], g = E * sunE[1], bl = E * sunE[2];
      if (field && inside) { const p = Math.min(P.x - 1, a >> 1) + P.x * (Math.min(P.y - 1, b >> 1) + P.y * Math.min(P.z - 1, c >> 1)), w = p * 8, m = Math.max(0.15, 1 + 2 * (field[w + 4] * nx + field[w + 5] * ny + field[w + 6] * nz)) * PI; r += field[w] * m; g += field[w + 1] * m; bl += field[w + 2] * m; }
      rad[q * 3] = r * al[0] / PI; rad[q * 3 + 1] = g * al[1] / PI; rad[q * 3 + 2] = bl * al[2] / PI; return q; };
    for (let pk = 0; pk < P.z; pk++) for (let pj = 0; pj < P.y; pj++) for (let pi = 0; pi < P.x; pi++) {
      const w = pi + P.x * (pj + P.y * pk); // probe: the first empty voxel of its 2x2x2 cell
      let ci = -1, cj, ck; for (let q = 0; q < 8 && ci < 0; q++) { const a = pi * 2 + (q & 1), b = pj * 2 + ((q >> 1) & 1), c = pk * 2 + (q >> 2); if (!occ[at(a, b, c)]) { ci = a; cj = b; ck = c; } } if (ci < 0) { solid[w] = 1; continue; }
      let r = 0, g = 0, b = 0, vis = 0, lx = 0, ly = 0, lz = 0, ls = 0;
      for (const d of dirs) {
        let i = ci, j = cj, k = ck; const sx = d[0] > 0 ? 1 : -1, sy = d[1] > 0 ? 1 : -1, sz = d[2] > 0 ? 1 : -1, tx = Math.abs(v / d[0]), ty = Math.abs(vy / d[1]), tz = Math.abs(v / d[2]); let mx = tx * 0.5, my = ty * 0.5, mz = tz * 0.5, f = 0, hit = -1, gr = 0;
        for (let n = 0; n < 200; n++) { if (mx < my && mx < mz) { i += sx; mx += tx; f = sx > 0 ? 0 : 1; if (i < 0 || i >= G.nx) break; } else if (my < mz) { j += sy; my += ty; f = sy > 0 ? 2 : 3; if (j >= G.ny) break; if (j < 0) { gr = 1; break; } } else { k += sz; mz += tz; f = sz > 0 ? 4 : 5; if (k < 0 || k >= G.nz) break; } if (occ[at(i, j, k)]) { hit = surf(i, j, k, f) * 3; break; } }
        let R, Gg, B; if (hit >= 0) { R = rad[hit]; Gg = rad[hit + 1]; B = rad[hit + 2]; } else if (d[1] >= 0 && !gr) { sky(d[0], d[1], d[2], o); R = o[0]; Gg = o[1]; B = o[2]; vis++; } else { R = 0.36; Gg = 0.44; B = 0.17; }
        r += R; g += Gg; b += B; const l = R * 0.3 + Gg * 0.55 + B * 0.15; ls += l; lx += l * d[0]; ly += l * d[1]; lz += l * d[2]; }
      const n = dirs.length, q = w * 8; out[q] = r / n; out[q + 1] = g / n; out[q + 2] = b / n; out[q + 3] = Math.min(1, vis / n * 2); ls = ls || 1; out[q + 4] = lx / ls; out[q + 5] = ly / ls; out[q + 6] = lz / ls; }
    for (let it = 0; it < 2; it++) { const s2 = solid.slice(); for (let k = 0; k < P.z; k++) for (let j = 0; j < P.y; j++) for (let i = 0; i < P.x; i++) { const w = i + P.x * (j + P.y * k); if (!solid[w]) continue; let n = 0; const acc = [0, 0, 0, 0, 0, 0, 0]; for (const [a, b, c] of [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]) { const x = i + a, y = j + b, z = k + c; if (x < 0 || y < 0 || z < 0 || x >= P.x || y >= P.y || z >= P.z) continue; const q = x + P.x * (y + P.y * z); if (solid[q]) continue; for (let t = 0; t < 7; t++) acc[t] += out[q * 8 + t]; n++; } if (n) { for (let t = 0; t < 7; t++) out[w * 8 + t] = acc[t] / n; s2[w] = 0; } } solid.set(s2); }
    field = out; }
  prev = field; postMessage({ field: field.slice(), dims: P, ms: performance.now() - t0 }); }
