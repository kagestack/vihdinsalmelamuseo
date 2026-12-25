// Where everything stands: poles, signs, mailboxes, fences, yards and shore, worked out once from the map
import { K } from './kartta.js';
import { rng } from './geo.js';
import {
  PRINTS, DRIVEN, groundAt, halfWidth, nearRoad, offRoad, offHouse, inWater, inField, inForest, inRes, nearShore,
  waterY, toWorld, printsNear, free, take,
} from './kyla-kartta.js';
import { kindOf, SKIP } from './kyla-talot.js';

const PI = Math.PI;
/** Items {name, x, z, ry, big, lift, flat} and wires {a, b, kind}. */
export const THINGS = [], WIRES = [];
const put = (name, x, z, ry = 0, o = {}) => { const e = { name, x, z, ry, ...o }; THINGS.push(e); return e; };
const seedOf = t => { let h = 7; for (const c of String(t)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
const length = p => { let l = 0; for (let i = 0; i + 3 < p.length; i += 2) l += Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]); return l; };
/** Point s metres along a road: {x, z, dx, dz}. */
function along(p, s) {
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = Math.hypot(dx, dz);
    if (l > 1e-6 && (s <= l || i + 5 >= p.length)) { const t = Math.min(1, s / l); return { x: p[i] + dx * t, z: p[i + 1] + dz * t, dx: dx / l, dz: dz / l }; }
    s -= l;
  }
  return null;
}
const RANK = { trunk: 6, tertiary: 5, unclassified: 4, residential: 3, service: 2, unknown: 1, track: 1 };
const rank = r => RANK[r.c] || 0, inside = (x, z, m = 60) => { const [a, b, c, d] = K.rect; return x > a - m && x < c + m && z > b - m && z < d + m; };
const facing = (dx, dz) => Math.atan2(dx, dz); // turns +z to look along (dx, dz)
const homes = new Set(['rintama', 's70', 's90', 'vanha', 'uusi']);

/* ---------- junctions ---------- */
/** Every place where a road ends on another one. d points from the junction along the side road. */
const MOUTHS = [];
function junctions() {
  for (const r of K.roads) {
    if (!DRIVEN.has(r.c) && r.c !== 'track') continue; const p = r.p, n = p.length, len = length(p); if (len < 25) continue;
    for (const end of [0, 1]) {
      const x = end ? p[n - 2] : p[0], z = end ? p[n - 1] : p[1]; if (!inside(x, z)) continue;
      const main = nearRoad(x, z, 1.5, o => o !== r && (DRIVEN.has(o.c) || o.c === 'track') && rank(o) >= rank(r) && !(o.n && o.n === r.n)); if (!main) continue;
      const at = along(end ? reverse(p) : p, 10); const o = main.s.r;
      if (rank(o) === rank(r) && MOUTHS.some(m => Math.hypot(m.x - x, m.z - z) < 4)) continue;
      MOUTHS.push({ x, z, r, main: o, dx: at.dx, dz: at.dz, mx: main.s.dx / main.s.l, mz: main.s.dz / main.s.l, len });
    }
  }
}
const reverse = p => { const o = []; for (let i = p.length - 2; i >= 0; i -= 2) o.push(p[i], p[i + 1]); return o; };

/* ---------- signs ---------- */
/** Stand something beside a road at the first free spot out from its edge. */
function beside(name, x, z, nx, nz, from, ry, r = 0.35, o = {}) {
  for (const d of [0, 0.5, 1, 1.6]) { const a = x + nx * (from + d), b = z + nz * (from + d); if (offRoad(a, b, 4) > 0.35 && free(a, b, r, { road: r })) { take(a, b, r + 0.15); return put(name, a, b, ry, o); } }
  return null;
}
function signs() {
  for (const m of MOUTHS) {
    const { r, main: o } = m, hw = halfWidth(r), out = halfWidth(o) + 1.4, rx = -m.dz, rz = m.dx; // (rx, rz): to the right when coming out of the junction along the side road
    const paved = rank(o) >= 4 && (rank(r) >= 3 || r.n);
    if (r.n && rank(o) >= 2) { // names of the side road and of the road it leaves
      const s = rank(o) >= 5 ? 2.2 : 1.2, x = m.x + m.dx * (out + s) + rx * 0, z = m.z + m.dz * (out + s), a = facing(m.dx, m.dz) + PI / 2, b = o.n && o.n !== r.n ? facing(m.mx, m.mz) + PI / 2 : null;
      const turn = b === null ? 0 : Math.round((b - a) * 180 / PI); beside(b === null ? `katukyltti:${r.n}` : `katukyltti:${r.n}:${turn}:${o.n}`, x, z, rx, rz, hw + 0.7, a - PI);
    }
    if (paved && rank(o) > rank(r) && rank(o) >= 5 || (rank(o) === 4 && r.n && rank(r) === 3 && o.s === 'paved')) // drivers coming out give way
      beside('merkki:kolmio', m.x + m.dx * (out + 1), m.z + m.dz * (out + 1), -rx, -rz, hw + 0.6, facing(m.dx, m.dz));
  }
  for (const p of K.points) if (p.c === 'give_way' && inside(...p.p)) { const n = nearRoad(p.p[0], p.p[1], 12, r => DRIVEN.has(r.c)); if (!n || THINGS.some(t => t.name === 'merkki:kolmio' && Math.hypot(t.x - n.x, t.z - n.z) < 14)) continue; const s = n.s, e = K.roads[s.r.i].p, k = Math.hypot(e[0] - n.x, e[1] - n.z) < Math.hypot(e[e.length - 2] - n.x, e[e.length - 1] - n.z) ? -1 : 1, dx = s.dx / s.l * k, dz = s.dz / s.l * k; beside('merkki:kolmio', n.x, n.z, -dz, dx, halfWidth(s.r) + 0.6, facing(-dx, -dz)); }
  // speed limits where the limit begins
  const ends = new Map(), key = (x, z) => Math.round(x) + ',' + Math.round(z);
  for (const r of K.roads) if (DRIVEN.has(r.c)) { const p = r.p; for (const k of [key(p[0], p[1]), key(p[p.length - 2], p[p.length - 1])]) (ends.get(k) || ends.set(k, []).get(k)).push(r); }
  for (const r of K.roads) if (r.v && r.v <= 100) for (const end of [0, 1]) {
    const p = end ? reverse(r.p) : r.p, near = (ends.get(key(p[0], p[1])) || []).filter(o => o !== r && o.v === r.v && rank(o) === rank(r)); if (near.length || length(p) < 60) continue;
    const a = along(p, 16); if (inside(a.x, a.z)) beside('merkki:rajoitus:' + r.v, a.x, a.z, -a.dz, a.dx, halfWidth(r) + 1, facing(-a.dx, -a.dz));
  }
  for (const r of K.roads) if (rank(r) >= 5) { // main road signs and edge posts
    const len = length(r.p); for (const p of [r.p, reverse(r.p)]) for (let s = 420; s < len - 60; s += 1300) { const a = along(p, s); if (inside(a.x, a.z)) beside('merkki:etuajo', a.x, a.z, -a.dz, a.dx, halfWidth(r) + 1.3, facing(-a.dx, -a.dz)); }
    if (r.c === 'trunk') for (let s = 30; s < len; s += 60) { const a = along(r.p, s); for (const k of [-1, 1]) { const x = a.x - a.dz * k * 6.2, z = a.z + a.dx * k * 6.2; if (inside(x, z) && offRoad(x, z, 3) > 0.7 && !inWater(x, z)) put('reunapaalu', x, z, facing(a.dx, a.dz) + (k < 0 ? PI : 0)); } }
  }
  const names = [['Oinasjoki', -2126, 1003, 420], ['Hopeaniemi', 0, 0, 330], ['Oravala', -300, 330, 420], ['Kaukoila', -3547, 88, 160], ['Koikkala', 860, -1304, 200], ['Irjala', 1018, -764, 200]];
  const spa = PRINTS[818]; names[1][1] = spa.x; names[1][2] = spa.z;
  for (const [t, cx, cz, far] of names) for (const r of K.roads) {
    if (!r.n || rank(r) < 4 || (t === 'Oravala' && r.n !== 'Oravalantie')) continue; let was = null; const len = length(r.p);
    for (let s = 0; s < len; s += 8) { const a = along(r.p, s), d = Math.hypot(a.x - cx, a.z - cz) - far; if (was !== null && was * d < 0) { const k = d < 0 ? 1 : -1; if (!THINGS.some(o => o.name === 'paikannimi:' + t && Math.hypot(o.x - a.x, o.z - a.z) < 130)) beside('paikannimi:' + t, a.x, a.z, -a.dz * k, a.dx * k, halfWidth(r) + 2.4, facing(-a.dx * k, -a.dz * k), 0.8); } was = d; }
  }
  for (const p of K.points) if (p.c === 'bus_stop' && inside(...p.p, 350)) {
    const n = nearRoad(p.p[0], p.p[1], 25, r => rank(r) >= 4); if (!n) continue; const { s } = n, tx = s.dx / s.l, tz = s.dz / s.l, k = (p.p[0] - n.x) * -tz + (p.p[1] - n.z) * tx > 0 ? 1 : -1, hw = halfWidth(s.r), nx = -tz * k, nz = tx * k;
    beside('merkki:pysakki', n.x, n.z, nx, nz, hw + 1.1, facing(-tx * k, -tz * k)); // its face meets the traffic on this side
    if (rank(s.r) >= 5) beside('katos', n.x - tx * k * 5, n.z - tz * k * 5, nx, nz, hw + 3.1, facing(-nx, -nz), 1.5, { base: 1 });
  }
}

/* ---------- mailboxes ---------- */
function mail() {
  for (const m of MOUTHS) {
    const { r, main: o } = m; if (rank(o) < 3 || rank(r) > 3 || (rank(r) === 3 && rank(o) === 3 && r.n !== o.n && inRes(m.x, m.z) && seedOf(r.n) % 3)) continue;
    let n = 0; const seen = new Set(), len = Math.min(m.len, 420), p = Math.hypot(r.p[0] - m.x, r.p[1] - m.z) < 2 ? r.p : reverse(r.p);
    for (let s = 5; s < len; s += 20) { const a = along(p, s); for (const f of printsNear(a.x, a.z, 32)) if (!seen.has(f.i)) { seen.add(f.i); if (homes.has(kindOf(f)) || (kindOf(f) === 'mokki' && f.area > 55)) n++; } }
    if (!n) continue; n = Math.min(9, n); const side = seedOf(m.x) % 2 ? 1 : -1, tx = m.mx * side, tz = m.mz * side, w = halfWidth(r) + 1.2 + n * 0.18, k = m.dx * -m.mz + m.dz * m.mx > 0 ? 1 : -1, nx = -m.mz * k, nz = m.mx * k; // beside the bigger road, facing it
    beside(`postit:${n}:${seedOf(m.z) % 40}`, m.x + tx * w, m.z + tz * w, nx, nz, halfWidth(o) + 0.9, facing(-nx, -nz), 0.35 + n * 0.15);
  }
  for (const f of PRINTS) { // houses right on a road have their own box
    if (!homes.has(kindOf(f)) || !inside(f.x, f.z)) continue; const n = nearRoad(f.x, f.z, 34, r => rank(r) >= 3), q = rng(f.i + 4000); if (!n || q() > 0.55) continue;
    const tx = n.s.dx / n.s.l, tz = n.s.dz / n.s.l, l = Math.hypot(f.x - n.x, f.z - n.z) || 1, nx = (f.x - n.x) / l, nz = (f.z - n.z) / l, s = (q() - 0.5) * 14;
    beside(`postit:1:${f.i % 40}`, n.x + tx * s, n.z + tz * s, nx, nz, halfWidth(n.s.r) + 0.8, facing(-nx, -nz), 0.4);
  }
}

/* ---------- poles and wires ---------- */
const clear = (a, b) => { for (let t = 0.1; t < 1; t += 0.13) if (offHouse(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t, 1.5) < 0.6) return false; return true; };
function poles(tops) {
  const ends = [], all = [];
  for (const r of K.roads) {
    if (!['tertiary', 'unclassified', 'residential'].includes(r.c) && !(r.c === 'service' && r.n)) continue;
    const len = length(r.p); if (len < 60) continue; const h = seedOf(r.n || r.i), side = h % 2 ? 1 : -1, arm = rank(r) >= 4 && h % 5 < 3 ? 1 : 0; let last = null;
    for (let s = 14; s < len - 6; s += 43) {
      let e = null;
      for (const shift of [0, 6, -6, 12, -12]) {
        const a = along(r.p, Math.min(len - 3, Math.max(3, s + shift))), town = inRes(a.x, a.z), off = halfWidth(r) + (town ? 1.7 : 3.3), x = a.x - a.dz * off * side, z = a.z + a.dx * off * side; if (!inside(x, z, 200)) break;
        if (offHouse(x, z, 2) < 1.8 || !free(x, z, 0.4, { road: -0.5 })) continue;
        const lamp = town && !arm ? 1 : 0, up = arm ? facing(a.dx, a.dz) : facing(a.dz * side, -a.dx * side); take(x, z, 0.6); e = put(`pylvas:${arm}:${lamp}`, x, z, up, { big: 1, arm, wires: [] }); break;
      }
      if (!e) continue; all.push(e); if (last && Math.hypot(last.x - e.x, last.z - e.z) < 80 && clear(last, e)) wire(last, e); else if (last) ends.push(last); if (!last || !last.wires.length) ends.push(e); last = e;
    }
    if (last) ends.push(last);
    if (r.c === 'tertiary') for (let s = 20; s < len; s += 46) { const a = along(r.p, s), x = a.x + a.dz * (halfWidth(r) + 1.6) * side, z = a.z - a.dx * (halfWidth(r) + 1.6) * side; if (inRes(a.x, a.z) && inside(x, z) && free(x, z, 0.3, { road: -0.4 })) { take(x, z, 0.5); put('lamppu', x, z, facing(-a.dz * side, a.dx * side), { big: 1 }); } }
  }
  for (const e of ends) { // join up neighbouring lines
    if (e.wires.length > 1) continue; let best = null, bd = 68; for (const o of all) { const d = Math.hypot(o.x - e.x, o.z - e.z); if (o === e || d >= bd || d < 4 || e.wires.some(w => w.a === o || w.b === o)) continue; if (clear(e, o)) { bd = d; best = o; } } if (best) wire(e, best, 0);
  }
  for (const f of PRINTS) { // a line to each house
    const k = kindOf(f); if (!homes.has(k) && k !== 'rivi' && !(k === 'mokki' && f.area > 40) || !tops.has(f.i)) continue; let best = null, bd = 48; for (const o of all) { const d = Math.hypot(o.x - f.x, o.z - f.z); if (d < bd) { bd = d; best = o; } } if (!best) continue;
    const a = best.x - f.x, b = best.z - f.z, lx = a * f.cos - b * f.sin, lz = a * f.sin + b * f.cos, c = Math.max(-f.w / 2 + 0.3, Math.min(f.w / 2 - 0.3, lx)), d = Math.abs(lx) > f.w / 2 ? 0 : Math.sign(lz) * f.d / 2, x = Math.abs(lx) > f.w / 2 ? Math.sign(lx) * f.w / 2 : c, [wx, wz] = toWorld(f, x, d), end = { x: wx, z: wz, y: tops.get(f.i) + (Math.abs(lx) > f.w / 2 ? 0.5 : -0.1) };
    let ok = true; for (let t = 0.1; t < 0.9; t += 0.15) { const px = best.x + (wx - best.x) * t, pz = best.z + (wz - best.z) * t; if (printsNear(px, pz, 1).some(o => o !== f)) ok = false; } if (ok) wire(best, end, 2);
  }
}
/** kind 1: three bare wires on a cross arm, 0: one thick bundle, 2: the thin one to a house. */
function wire(a, b, kind = a.arm && b.arm ? 1 : 0) { const w = { a, b, kind }; WIRES.push(w); a.wires.push(w); b.wires?.push(w); }

/* ---------- yards ---------- */
function yards(info) {
  for (const f of PRINTS) {
    if (SKIP.has(f.i) || !inside(f.x, f.z)) continue; const k = kindOf(f), q = rng(f.i * 53 + 17), i = info.get(f.i), out = i?.out || 1, chance = p => q() < p;
    // a free place on one side of the house (local coordinates), at least r clear
    const spot = (r, side, near = 1, far = 12, slope = 0.2) => { for (let n = 0; n < 9; n++) { const lx = (q() * 2 - 1) * (f.w / 2 + 6), lz = side * (f.d / 2 + near + r + q() * (far - near)), [x, z] = toWorld(f, side ? lx : (q() < 0.5 ? -1 : 1) * (f.w / 2 + near + r + q() * (far - near)), side ? lz : (q() * 2 - 1) * f.d / 2); if (!free(x, z, r + 0.35) || offRoad(x, z, 3) < 0.8 + r || inField(x, z)) continue; if (Math.abs(groundAt(x + r, z) - groundAt(x - r, z)) + Math.abs(groundAt(x, z + r) - groundAt(x, z - r)) > slope * r * 2.4) continue; return [x, z]; } return null; };
    const set = (name, r, side, ry, near, far, slope) => { const p = spot(r, side, near, far, slope); if (!p) return null; take(p[0], p[1], r + 0.2); return put(name, p[0], p[1], ry ?? q() * 6.28); }, a = f.ang, S = () => Math.floor(q() * 7);
    if (homes.has(k)) {
      const old = k === 'vanha' || k === 'rintama', car = () => `auto:${['sedan', 'farmari', 'hatti', 'farmari', 'paku'][Math.floor(q() * 4.35)]}:${Math.floor(q() * 8)}`;
      if (chance(0.72)) set(car(), 2.2, out, a + (chance(0.5) ? PI / 2 : 0) + (q() - 0.5) * 0.3, 2.5, 10, 0.14); if (chance(0.2)) set(car(), 2.2, 0, a + (q() - 0.5) * 0.3, 2, 6, 0.14);
      for (let n = chance(0.45) ? 2 : 1, j = 0; j < n; j++) { const [x, z] = toWorld(f, (f.w / 2 - 0.6 - j * 0.75) * (f.i % 2 ? 1 : -1), -out * (f.d / 2 + 0.75)); if (free(x, z, 0.4)) { take(x, z, 0.45); put('jateastia:' + j, x, z, a + (out > 0 ? PI : 0)); } }
      if (chance(old ? 0.55 : 0.3)) for (let n = 1 + Math.floor(q() * 3); n--;) set('omenapuu:' + S(), 1.8, chance(0.5) ? -out : out, undefined, 3, 14, 0.5);
      if (chance(0.55)) set('puutarha:' + S() % 3, 1.3, -out, a + (q() - 0.5), 2.5, 8); if (chance(0.4)) set('grilli', 0.4, -out, undefined, 1.5, 6); if (chance(0.42)) set('lipputanko:' + (chance(0.6) ? 1 : 0), 0.6, out, undefined, 4, 9, 0.6);
      if (chance(0.2)) set('trampoliini', 2, -out, undefined, 3, 12, 0.12); if (chance(0.22)) set('keinu', 1.6, -out, a, 3, 12, 0.15); if (chance(0.3)) set('pyykit:' + S(), 2.3, -out, a, 3, 10, 0.2); if (chance(0.15)) set('kasvihuone', 2, -out, a, 3, 12, 0.12); if (chance(0.12)) set('koppi', 0.8, out, a + (out > 0 ? 0 : PI), 2, 8); if (chance(0.25)) set('peravaunu', 2, 0, a, 2, 8, 0.14);
      if (chance(0.42)) { const p = spot(1.4, -out, 2, 12, 0.6); if (p) for (let n = 2 + Math.floor(q() * 3), j = 0; j < n; j++) { const x = p[0] + f.cos * j * 1.7, z = p[1] - f.sin * j * 1.7; if (free(x, z, 0.8)) { take(x, z, 0.8); put('marjapensas:' + S(), x, z, q() * 6); } } }
      if (chance(0.5) && i?.door) for (const s of [-1, 1]) { const [x, z] = toWorld(f, i.door + s * 2.6, out * (f.d / 2 + 0.55)); if (Math.abs(i.door + s * 2.6) < f.w / 2 - 0.9 && free(x, z, 0.3)) { take(x, z, 0.8); put('kukkapenkki:' + S(), x, z, a); } }
      if (chance(0.3)) wall('halot', 1.35);
      edge(f, q, old);
    } else if (k === 'mokki' || k === 'sauna') { if (chance(0.45)) wall('halot', 1.35); if (chance(0.4)) set('puutarha:' + S() % 3, 1.3, out, a, 2.5, 7); if (chance(0.3)) set('grilli', 0.4, out, undefined, 2, 6); if (k === 'mokki' && chance(0.4)) set(`auto:${chance(0.6) ? 'farmari' : 'sedan'}:${Math.floor(q() * 8)}`, 2.2, chance(0.5) ? out : -out, undefined, 3, 12, 0.14); if (chance(0.3)) set('lipputanko:1', 0.6, out, undefined, 4, 9, 0.7); }
    else if (k === 'talli' && i?.gate && chance(0.35)) { const [gx, gz, nx, nz] = i.gate, x = gx + nx * 5.4, z = gz + nz * 5.4; if (free(x, z, 1.9)) { take(x, z, 2.2); put(`auto:${['sedan', 'farmari', 'hatti'][S() % 3]}:${S()}`, x, z, facing(nx, nz)); } }
    else if (k === 'halli' || k === 'navetta' || k === 'lato') {
      if (chance(0.55)) set('traktori:' + S() % 4, 2.4, out, undefined, 4, 12, 0.12); if (chance(0.4)) set('peravaunu', 2, out, a, 3, 10, 0.14); if (chance(0.5)) { const p = spot(2, -out, 3, 14, 0.12); if (p) for (let j = 0; j < 3 + S(); j++) { const x = p[0] + f.cos * j * 1.45, z = p[1] - f.sin * j * 1.45; if (free(x, z, 0.75)) { take(x, z, 0.72); put('paali:' + f.i % 2, x, z, a); } } }
    } else if (k === 'rivi') for (let n = 4; n--;) set(`auto:${['sedan', 'farmari', 'hatti'][S() % 3]}:${Math.floor(q() * 8)}`, 2.2, out, a + PI / 2, 4, 12, 0.14);
    else if (k === 'laitos' && f.area > 2000) for (let n = 0; n < 4; n++) set('lipputanko:0', 0.6, out, undefined, 8, 16);
    function wall(name, len) { const s = chance(0.5) ? 1 : -1, [x, z] = toWorld(f, s * (f.w / 2 + 0.75), (q() - 0.5) * (f.d - 2.6)); if (f.d > 3 && free(x, z, 0.55)) { take(x, z, len * 0.8); put(name, x, z, a + s * PI / 2); } }
  }
}
function edge(f, q, old) { // hedge or fence between the yard and the road
  const n = nearRoad(f.x, f.z, 38, r => rank(r) >= 3), u = q(); if (!n || u > 0.52) return; const tx = n.s.dx / n.s.l, tz = n.s.dz / n.s.l, l = Math.hypot(f.x - n.x, f.z - n.z) || 1, nx = (f.x - n.x) / l, nz = (f.z - n.z) / l, off = halfWidth(n.s.r) + 2.4; if (l < off + f.d / 2 + 1.5) return;
  const kind = u < 0.27 ? 'pensasaita' : old && u < 0.4 ? 'vinoaita' : 'lauta-aita:' + (u < 0.46 ? 'f0eee6' : '8c2f20'), step = kind === 'pensasaita' ? 2 : 3, half = Math.min(17, f.w / 2 + 5), ry = -Math.atan2(tz, tx);
  for (let s = -half; s < half; s += step) { const x = n.x + tx * s + nx * off, z = n.z + tz * s + nz * off, m = nearRoad(x, z, 20, r => r === n.s.r); if (!m || Math.abs(m.d - off) > 1.6 || offRoad(x, z, 4) < 1.6 || offRoad(x + tx * 1.2, z + tz * 1.2, 4) < 1.3 || offRoad(x - tx * 1.2, z - tz * 1.2, 4) < 1.3 || offHouse(x, z, 3) < 1.6 || !free(x, z, 0.5)) continue; put(kind === 'pensasaita' ? 'pensasaita:' + Math.floor(q() * 5) : kind, x, z, ry, { follow: 1 }); take(x, z, step * 0.42); }
}

/* ---------- fields, forest and shore ---------- */
function farmland() {
  K.fields.forEach((rings, i) => {
    const p = rings[0], q = rng(i * 91 + 7); let a2 = 0; for (let k = 0; k + 3 < p.length; k += 2) a2 += p[k] * p[k + 3] - p[k + 2] * p[k + 1]; const ha = Math.abs(a2) / 2e4, len = length(p); if (!inside(p[0], p[1])) return;
    if (ha > 0.35 && ha < 3.2 && len < 760 && q() < 0.2) { for (let s = 3; s < len - 3; s += 6) { const a = along(p, s); if (inField(a.x, a.z) || true) { if (offRoad(a.x, a.z, 5) > 1.2 && free(a.x, a.z, 0.8) && free(a.x + a.dx * 2.5, a.z + a.dz * 2.5, 0.3)) put('lanka-aita', a.x, a.z, -Math.atan2(a.dz, a.dx), { follow: 1 }); } } return; }
    if (ha < 0.8 || q() > 0.42) return; const s0 = q() * len, tone = q() < 0.3 ? 1 : 0, sg = a2 > 0 ? 1 : -1; // bales in a row just inside the edge
    for (let j = 0, n = 4 + Math.floor(q() * 9); j < n; j++) { const a = along(p, (s0 + j * 1.42) % len), x = a.x - a.dz * 5 * sg, z = a.z + a.dx * 5 * sg; if (inField(x, z) && free(x, z, 0.75)) { take(x, z, 0.7); put('paali:' + tone, x, z, -Math.atan2(a.dz, a.dx)); } }
  });
  for (const r of K.roads) { // timber waiting at the roadside
    if (!['track', 'unclassified', 'service', 'unknown'].includes(r.c)) continue; const q = rng(r.i * 17 + 3), len = length(r.p);
    for (let s = 60 + q() * 300; s < len; s += 700 + q() * 900) { const a = along(r.p, s), k = q() < 0.5 ? 1 : -1, d = halfWidth(r) + 4.2, x = a.x - a.dz * d * k, z = a.z + a.dx * d * k; if (!inForest(x, z) || !inside(x, z) || !free(x, z, 2.4)) continue; take(x, z, 2.6); put(`tukkipino:${3 + Math.floor(q() * 4)}:${Math.floor(q() * 9)}`, x, z, -Math.atan2(a.dz, a.dx) + PI / 2); }
  }
  for (const p of K.points) {
    const [x, z] = p.p; if (!inside(x, z)) continue; const n = nearRoad(x, z, 12), ry = n ? facing(n.s.dx, n.s.dz) : 0;
    if (p.c === 'lift_gate') put('puomi', x, z, ry); else if (p.c === 'gate') put('portti', x, z, ry); else if (p.c === 'bench') put('penkki', x, z, n ? facing(x - n.x, z - n.z) : 0); else if (p.c === 'waste_basket') put('jateastia:0', x, z, 0);
  }
}
const JETTIES = [];
function shore() {
  for (const f of PRINTS) {
    const k = kindOf(f); if (!homes.has(k) && k !== 'mokki' && k !== 'sauna' || !inside(f.x, f.z)) continue; const s = nearShore(f.x, f.z, 55), q = rng(f.i * 7 + 99); if (!s || JETTIES.some(j => Math.hypot(j.x - s.x, j.z - s.z) < 24)) continue;
    const y = waterY(s.x + s.nx * 6, s.z + s.nz * 6); if (!Number.isFinite(y) || y < -500) continue;
    let from = -3; while (from < 9 && groundAt(s.x + s.nx * from, s.z + s.nz * from) > y + 0.3) from += 0.4; const x0 = s.x + s.nx * (from - 0.8), z0 = s.z + s.nz * (from - 0.8), n = 2 + Math.floor(q() * 3); if (from >= 9 || offHouse(x0, z0, 4) < 2 || !inWater(x0 + s.nx * 7, z0 + s.nz * 7)) continue; JETTIES.push(s);
    for (let j = 0; j < n; j++) put(`laituri:${j === n - 1 ? 1 : 0}`, x0 + s.nx * j * 2.4, z0 + s.nz * j * 2.4, facing(s.nx, s.nz), { lift: y + 0.45, big: 0 });
    if (q() < 0.75) { const e = q() < 0.5 ? 1 : -1, over = q() < 0.35, d = from - (over ? 4 : 1.4), x = s.x + s.nx * d - s.nz * e * 2.4, z = s.z + s.nz * d + s.nx * e * 2.4; if (offHouse(x, z, 3) > 1.6) put(`vene:${Math.floor(q() * 4)}${over ? ':1' : ''}`, x, z, facing(-s.nx, -s.nz) + (q() - 0.5) * 0.5); }
  }
}
/** tops: wall height by building, info: front side, door and garage gate by building. */
export function planThings(tops, info) {
  // the museum has its own yard; its mailbox and signposts too
  for (const [x, z, r] of [[0, 5, 33], [-12, -2, 12], [-54, -5, 2], [-93, 33, 2], [-160, 135, 2]]) take(x, z, r);
  junctions(); signs(); mail(); poles(tops); yards(info); farmland(); shore(); return THINGS;
}
