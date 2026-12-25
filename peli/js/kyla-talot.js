// What kind of house stands on each real footprint, and its walls, roofs and openings. No drawing here.
import * as THREE from 'three';
import { L } from './kyla-aine.js';
import { mat } from './world.js';
import { rng } from './geo.js';
import { PRINTS, printsNear, nearRoad, nearShore, inField, inRes, groundAt, toWorld, toLocal } from './kyla-kartta.js';
import { PI, scale, ubox, color, chimneyShape, antenna, ladder, heatPump, lamp, upipe } from './kyla-osat.js';

const RED = [0x8c2f20, 0x842a1e, 0x95352a, 0x7e2c22], LIGHT = [0xd9b465, 0xe2cc92, 0xe9e5d9, 0xd2c9b4, 0xb4bcb6, 0xb3bab8, 0xa9b394, 0xdcc7a0, 0xc9b27c];
const BROWN = [0x5e3f29, 0x4b3322, 0x6b4a30], NEW = [0xe8e6df, 0xc3c5c3, 0x55595b, 0x3a3c3d, 0x8f9a94, 0xd8d3c6];
const WHITE = 0xf2efe6;
const pick = (r, a) => a[Math.floor(r() * a.length) % a.length];
const TILES = [0x8b4837, 0x7c4636, 0x434244, 0x6b6967], SHEET = [0x662a14, 0x35373a, 0x8f9598, 0x3f4f44, 0x54382a], FELT = [0x55555a, 0x7a4a40, 0x4c5a50];

/* ---------- which kind ---------- */
const SPECIAL = {
  818: 'laitos', 823: 'laitos', 820: 'laitos', 827: 'laitos', 393: 'koulu', 829: 'rivi', 804: 'rivi', 814: 'kota',
  780: 'navetta', 784: 'lato', 785: 'lato', 768: 'halli', 776: 'lato', 775: 'aitta', 779: 'aitta', 781: 'vanha', 786: 'rintama', 809: 'aitta', 808: 'mokki', 794: 'vaja', 773: 'sauna', 774: 'vaja', 810: 'vaja',
};
export const SKIP = new Set([777, 778]); // the museum itself, and the shed the yard already has
const kinds = new Map();
export function kindOf(f) {
  let k = kinds.get(f.i); if (!k) kinds.set(f.i, k = decide(f)); return k;
}
function decide(f) {
  if (SPECIAL[f.i]) return SPECIAL[f.i];
  const r = rng(f.i * 31 + 5), A = f.area, { t, c } = f.b, near = printsNear(f.x, f.z, 24).filter(o => o !== f && Math.hypot(o.x - f.x, o.z - f.z) < 24 + (o.w + f.w) / 4);
  const second = near.some(o => o.area > A * 1.35 && o.area > 48), town = inRes(f.x, f.z), farm = !town && (inField(f.x + 30, f.z) || inField(f.x - 30, f.z) || inField(f.x, f.z + 30) || inField(f.x, f.z - 30));
  const shore = nearShore(f.x, f.z, 70), d = shore ? shore.d : 99;
  if (t === 'industrial') return A > 40 ? 'halli' : 'talli';
  if (c === 'terrace') return 'rivi';
  if (A > 900) return 'halli';
  if (A > 380) return town ? 'rivi' : r() < 0.55 ? 'halli' : 'navetta';
  if (A < 13) return 'vaja';
  if (d < 32 && A < 46) return second || d < 22 ? 'sauna' : 'mokki';
  if (d < 70 && A < 105 && !town) return A < 40 && second ? 'vaja' : r() < 0.7 ? 'mokki' : 's90';
  if (t === 'residential' && A > 45) return old(f, r);
  if (A < 34 || (second && A < 48)) return farm && r() < 0.5 ? 'aitta' : r() < 0.45 ? 'vaja' : 'talli';
  if (second) return farm || A > 150 ? pick(r, ['lato', 'lato', 'navetta', 'halli']) : 'talli';
  if (A > 260 && farm) return pick(r, ['navetta', 'halli', 'lato']);
  return old(f, r);
}
function old(f, r) {
  const long = f.w / f.d, one = f.rects[0], A = (one.x1 - one.x0) * (one.z1 - one.z0);
  if (long < 1.32 && A > 48 && A < 100) return r() < 0.7 ? 'rintama' : r() < 0.5 ? 'vanha' : 'uusi';
  if (A < 48) return 'mokki';
  if (long > 1.9 || f.area > 175) return r() < 0.62 ? 's70' : 's90';
  return pick(r, ['s70', 's70', 's90', 's90', 'vanha', 'uusi', 'rintama']);
}

/* ---------- styles ---------- */
const wood = (r, list) => { const c = pick(r, list); return { l: r() < 0.55 ? L.RIMA : L.PANEELI, c }; };
const red = r => ({ l: L.PUNA, c: pick(r, RED) });
const tile = r => ({ l: L.KATTO, c: pick(r, TILES) }), sheet = r => ({ l: L.PELTI, c: pick(r, SHEET) }), felt = r => ({ l: L.HUOPA, c: pick(r, FELT) });
const STYLE = {
  vanha: r => ({ skin: r() < 0.55 ? red(r) : { l: L.RIMA, c: pick(r, LIGHT) }, H: 3.3, sill: 0.8, top: 2.25, win: { kind: r() < 0.5 ? 'vanha' : 'T', w: 1.0, gap: 1.5 }, roof: { ...(r() < 0.5 ? tile(r) : sheet(r)), p: 0.8, o: 0.45, og: 0.4 }, base: { l: L.KIVI, h: 0.5, c: 0xffffff }, door: ['umpi', pick(r, [0x4d6a58, 0x6b3a26, 0x3e5f78, 0xe8e4d8])], chimney: 1, gable: 1, trim: WHITE, corner: WHITE }),
  rintama: r => ({ skin: r() < 0.25 ? red(r) : wood(r, LIGHT), H: 3.1, sill: 0.9, top: 2.2, win: { kind: r() < 0.5 ? 'T' : 'puoli', w: 1.2, gap: 1.6 }, roof: { ...(r() < 0.45 ? tile(r) : r() < 0.6 ? sheet(r) : felt(r)), p: 0.95, o: 0.4, og: 0.35 }, base: { l: L.RAPPAUS, h: 0.75, c: 0xd2cfc8 }, door: [r() < 0.5 ? 'lasi' : 'umpi', pick(r, [0x6b3a26, 0x46614f, 0xe8e4d8, 0x7a4a2c])], chimney: 1, gable: 1, trim: WHITE, corner: r() < 0.8 ? WHITE : 0 }),
  s70: r => { const brick = r() < 0.72, tr = r() < 0.6 ? 0x4a3323 : WHITE; return { skin: brick ? { l: r() < 0.5 ? L.TIILI : L.KALKKI, c: 0xffffff } : { l: L.PANEELI, c: pick(r, LIGHT) }, gskin: { l: L.RIMA, c: tr === WHITE ? pick(r, LIGHT) : tr }, brick, H: 2.65, sill: 0.95, top: 2.15, win: { kind: 'sivu', w: 1.8, gap: 1.5 }, roof: { ...(r() < 0.4 ? felt(r) : r() < 0.6 ? tile(r) : sheet(r)), p: 0.3, o: 0.75, og: 0.6 }, base: { l: L.RAPPAUS, h: 0.3, c: 0xc6c3bd }, door: ['raita', pick(r, [0x5a3a24, 0x6d4426, 0x3f5a4c])], chimney: 1, trim: tr, corner: brick ? 0 : WHITE, porch: 'katos' }; },
  s90: r => { const brick = r() < 0.2; return { skin: brick ? { l: L.KALKKI, c: 0xffffff } : wood(r, LIGHT), brick, H: 2.85, sill: 0.9, top: 2.15, win: { kind: r() < 0.6 ? 'ruutu' : 'puoli', w: 1.2, gap: 1.6 }, roof: { ...(r() < 0.75 ? tile(r) : sheet(r)), p: 0.52, o: 0.55, og: 0.5 }, base: { l: L.RAPPAUS, h: 0.4, c: 0xcfccc5 }, door: ['lasi', pick(r, [0xe8e4d8, 0x46614f, 0x5b6f80, 0x7a4a2c])], chimney: 1, gable: 1, trim: WHITE, corner: brick ? 0 : WHITE, porch: 'kuisti' }; },
  uusi: r => { const c = pick(r, NEW), dark = c === 0x3a3c3d || c === 0x55595b; return { skin: { l: r() < 0.7 ? L.PANEELI : L.RIMA, c }, H: r() < 0.5 ? 5.4 : 3.1, sill: 0.6, top: 2.2, win: { kind: 'iso', w: 1.2, gap: 1.9 }, roof: { l: L.PELTI, c: 0x2c2d30, p: 0.42, o: 0.4, og: 0.35 }, base: { l: L.RAPPAUS, h: 0.35, c: 0x9b9a97 }, door: ['raita', dark ? 0xa9713f : 0x35373a], chimney: 1, trim: dark ? 0x232425 : WHITE, corner: dark ? 0 : WHITE, porch: 'kuisti', gable: 1 }; },
  mokki: r => { const log = r() < 0.45; return { skin: log ? { l: L.HIRSI, c: pick(r, [0xffffff, 0xd8b896, 0xb08a68]) } : r() < 0.5 ? red(r) : { l: L.RIMA, c: pick(r, BROWN) }, H: 2.45, sill: 0.95, top: 2.05, win: { kind: 'ruutu', w: 1.0, gap: 1.7 }, roof: { ...(r() < 0.6 ? felt(r) : sheet(r)), p: 0.48, o: 0.5, og: 0.6 }, base: { l: L.RAPPAUS, h: 0.4, c: 0xbab6ae, posts: 1 }, door: ['lauta', pick(r, [0x5b3d28, 0x35503f, 0xe8e4d8])], chimney: 1, trim: r() < 0.65 ? WHITE : 0x6a4a30, corner: log ? 0 : WHITE, porch: 'kuisti' }; },
  sauna: r => ({ ...STYLE.mokki(r), H: 2.3, win: { kind: 'puoli', w: 0.8, gap: 1.8 }, few: 1 }),
  vaja: r => ({ skin: r() < 0.5 ? red(r) : r() < 0.6 ? { l: L.HARMAA, c: 0xffffff } : { l: L.RIMA, c: pick(r, BROWN) }, H: 2.15, sill: 1.05, top: 1.95, win: { kind: 'puoli', w: 0.6, gap: 3 }, few: 1, mono: r() < 0.4, roof: { ...(r() < 0.5 ? felt(r) : sheet(r)), p: 0.42, o: 0.28, og: 0.25 }, base: { l: L.RAPPAUS, h: 0.15, c: 0xb0aca4 }, door: ['lauta', 0], trim: WHITE, corner: r() < 0.6 ? WHITE : 0 }),
  aitta: r => ({ ...STYLE.vaja(r), skin: red(r), mono: false, H: 2.4, roof: { ...(r() < 0.5 ? tile(r) : sheet(r)), p: 0.7, o: 0.35, og: 0.35 }, base: { l: L.KIVI, h: 0.3, c: 0xffffff }, door: ['pari', 0x6d2a1f], corner: WHITE }),
  talli: r => ({ skin: r() < 0.3 ? red(r) : r() < 0.4 ? { l: L.KALKKI, c: 0xffffff, brick: 1 } : wood(r, LIGHT), H: 2.6, sill: 1.1, top: 2.1, win: { kind: 'puoli', w: 0.9, gap: 3 }, few: 1, roof: { ...(r() < 0.5 ? tile(r) : sheet(r)), p: 0.42, o: 0.4, og: 0.35 }, base: { l: L.RAPPAUS, h: 0.12, c: 0xc0bdb6 }, garage: pick(r, [0xefece4, 0x6b4a30, 0xb9bdbd, 0x4a5b50]), door: ['umpi', 0xe8e4d8], trim: WHITE, corner: WHITE }),
  lato: r => ({ skin: r() < 0.62 ? red(r) : { l: L.HARMAA, c: 0xffffff }, H: 3.7, sill: 1.5, top: 3.1, win: { kind: 'ruutu', w: 0.8, h: 0.7, gap: 5 }, few: 1, roof: { ...(r() < 0.6 ? sheet(r) : tile(r)), p: 0.6, o: 0.45, og: 0.45 }, base: { l: L.KIVI, h: 0.25, c: 0xffffff }, barn: [2.8, 3.0], door: ['pari', 0x6d2a1f], trim: WHITE, corner: WHITE }),
  navetta: r => ({ skin: r() < 0.5 ? { l: L.KALKKI, c: 0xffffff, brick: 1 } : { l: L.TIILI, c: 0xffffff, brick: 1 }, gskin: red(r), brick: 1, H: 3.1, sill: 1.3, top: 2.4, win: { kind: 'ruutu', w: 1.1, h: 0.8, gap: 2 }, roof: { ...(r() < 0.6 ? sheet(r) : tile(r)), p: 0.62, o: 0.45, og: 0.45 }, base: { l: L.RAPPAUS, h: 0.2, c: 0xbdb9b1 }, barn: [2.4, 2.4], door: ['pari', 0x6d2a1f], trim: WHITE, corner: 0 }),
  halli: r => ({ skin: { l: L.POIMU, c: pick(r, [0x9aa2a4, 0x7d8a80, 0x8a3a30, 0xc9c6ba]) }, metal: 1, H: 4.6, sill: 2.4, top: 3.6, win: { kind: 'iso', w: 1.2, h: 0.7, gap: 6 }, few: 1, roof: { l: L.POIMU, c: pick(r, [0x7a8083, 0x4a4d50, 0x642c18]), p: 0.28, o: 0.4, og: 0.35 }, base: { l: L.RAPPAUS, h: 0.15, c: 0xb9b6af }, barn: [3.6, 3.6], door: ['nosto', 0xd8d8d2], trim: 0xd8d8d2, corner: 0 }),
  rivi: r => ({ ...STYLE.s70(r), H: 2.8, unit: 7.2, porch: 'katos', chimney: 0 }),
  kota: r => ({ ...STYLE.mokki(r), H: 1.7, sill: 0.8, top: 1.4, win: { kind: 'puoli', w: 0.5, gap: 9 }, few: 1 }),
};

/* ---------- openings on a wall ---------- */
const edges = (len, cw) => { const n = Math.max(1, Math.round(len / cw)), a = []; for (let i = 0; i <= n; i++) a.push(len * i / n); return a; };
const clash = (w, c0, c1) => hidden(w, c0, c1) || w.holes.some(h => c0 < h.c1 + 0.01 && c1 > h.c0 - 0.01);
const hidden = (w, c0, c1) => w.hide?.some(([a, b]) => w.xs[c0] < b && w.xs[c1] > a);
function openWindows(w, st, r, density) {
  const n = w.xs.length - 1, cw = w.xs[1], len = w.xs[n], { kind, w: ww0, gap } = st.win, span = st.win.span || 1;
  for (let fl = 0; fl < w.floors.length; fl++) {
    const [r0, r1] = w.floors[fl]; let ww = Math.min(ww0, len - 0.7); if (ww < 0.5) return;
    ww = Math.round(ww * 10) / 10; const k = Math.ceil((ww + 0.24) / cw), m = Math.floor((len + gap * 0.3) / (ww * span + gap));
    for (let i = 0; i < m; i++) {
      if (r() > density) continue;
      const c0 = Math.max(0, Math.min(n - k, Math.round((i + 0.5) / m * n - k / 2))); if (hidden(w, c0, c0 + k) || w.holes.some(h => c0 < h.c1 && c0 + k > h.c0 && r0 < h.r1 && r1 > h.r0)) continue;
      const h = Math.min(st.win.h ?? 9, Math.round((w.ys[r1] - w.ys[r0]) * 100) / 100), v = Math.floor(r() * 5);
      w.holes.push({ c0, c1: c0 + k, r0, r1, w: ww, h, kind, v, trim: st.trim, brick: !!st.brick });
    }
  }
}
function openDoor(w, at, dw, dh, kind, col, trim, brick) { // at: 0..1 along the wall. Rows below the door top belong to it.
  const n = w.xs.length - 1, len = w.xs[n], cw = w.xs[1], k = Math.max(1, Math.ceil((dw + 0.16) / cw - 1e-6)); if (k > n) return null;
  dw = Math.round(Math.min(dw, k * cw - 0.1) * 10) / 10;
  const c0 = Math.max(0, Math.min(n - k, Math.round(at * len / cw - k / 2))); let r1 = w.ys.findIndex(y => y >= dh - 0.06); if (r1 < 1) r1 = w.ys.length - 1;
  if (clash(w, c0, c0 + k)) return null;
  const h = { c0, c1: c0 + k, r0: 0, r1, w: dw, h: Math.min(dh, Math.round(w.ys[r1] * 100) / 100), door: kind, color: col, trim, brick: !!brick }; w.holes.push(h);
  return { h, x: (w.xs[c0] + w.xs[c0 + k]) / 2, w };
}
const rowsOf = (H, st) => { // storeys of 2.8 m above one another
  const ys = [0, st.sill, st.top], floors = [[1, 2]]; let y = 2.8;
  while (H - y > 2.2) { ys.push(y + st.sill, y + st.top); floors.push([ys.length - 2, ys.length - 1]); y += 2.8; }
  if (H - ys[ys.length - 1] > 0.08) ys.push(H); else ys[ys.length - 1] = H; return { ys, floors };
};

/* ---------- pitched houses from rectangles ---------- */
const SIDES = [['z1', 0], ['x1', PI / 2], ['z0', PI], ['x0', -PI / 2]];
const sideEnds = (r, s) => s === 'z1' ? [r.x0, r.z1, r.x1, r.z1] : s === 'x1' ? [r.x1, r.z1, r.x1, r.z0] : s === 'z0' ? [r.x1, r.z0, r.x0, r.z0] : [r.x0, r.z0, r.x0, r.z1];
function visible(rects, i, s) { // stretches of a side not inside another rectangle, as [from, to] along it
  const [ax, az, bx, bz] = sideEnds(rects[i], s), len = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / len, uz = (bz - az) / len, ox = -uz * 0.06, oz = ux * 0.06; let out = [[0, len]];
  rects.forEach((q, j) => {
    if (j === i || q.gone || q.H < rects[i].H - 0.05) return; const px = ax + ox, pz = az + oz, a = ux ? (q.x0 - px) * ux : (q.z0 - pz) * uz, b = ux ? (q.x1 - px) * ux : (q.z1 - pz) * uz, lo = Math.min(a, b), hi = Math.max(a, b);
    if (ux ? !(pz > q.z0 && pz < q.z1) : !(px > q.x0 && px < q.x1)) return;
    // the same line in two rectangles: the first one keeps it
    out = out.flatMap(([f, t]) => hi <= f || lo >= t ? [[f, t]] : [[f, Math.max(f, lo)], [Math.min(t, hi), t]].filter(e => e[1] - e[0] > 0.25));
  });
  return { list: out, len, ax, az, ux, uz, hide: covered(rects, i, ax + ox, az + oz, ux, uz) };
}
const covered = (rects, i, px, pz, ux, uz) => rects.filter((q, j) => j !== i && !q.gone && (ux ? pz > q.z0 && pz < q.z1 : px > q.x0 && px < q.x1)).map(q => { const a = ux ? (q.x0 - px) * ux : (q.z0 - pz) * uz, b = ux ? (q.x1 - px) * ux : (q.z1 - pz) * uz; return [Math.min(a, b), Math.max(a, b)]; });
function wings(rects, st) { // how each extra rectangle joins the ones before it
  const main = rects[0]; main.H = st.H; main.axis = 'x'; main.cx = 0; main.cz = 0;
  for (let i = 1; i < rects.length; i++) {
    const r = rects[i], out = { z1: r.z1 - main.z1, z0: main.z0 - r.z0, x1: r.x1 - main.x1, x0: main.x0 - r.x0 }, dir = Object.keys(out).sort((a, b) => out[b] - out[a])[0];
    r.dir = dir; r.depth = out[dir];
    if (r.depth < 0.35) { r.gone = true; continue; }
    // only the part sticking out counts
    const t = { ...r }; if (dir === 'z1') t.z0 = Math.max(r.z0, main.z1 - 0.01); if (dir === 'z0') t.z1 = Math.min(r.z1, main.z0 + 0.01); if (dir === 'x1') t.x0 = Math.max(r.x0, main.x1 - 0.01); if (dir === 'x0') t.x1 = Math.min(r.x1, main.x0 + 0.01);
    if (rects.slice(1, i).every(o => o.gone || o.x1 <= t.x0 || o.x0 >= t.x1 || o.z1 <= t.z0 || o.z0 >= t.z1)) Object.assign(r, t);
    r.axis = dir[0]; const span = r.axis === 'z' ? r.x1 - r.x0 : r.z1 - r.z0, D = r.axis === 'z' ? main.z1 * 2 : main.z1 * 2;
    r.cx = (r.x0 + r.x1) / 2; r.cz = (r.z0 + r.z1) / 2; const small = span * r.depth < 24;
    r.H = small ? Math.min(st.H, 2.55) : st.H; r.lean = r.axis === 'z' && (span > D * 0.85 || (r.depth < 1.6 && span > 3.5));
    if (r.lean) { r.p = Math.min(0.28, Math.max(0.1, (st.H - 0.2 - 2.2) / r.depth)); r.H = st.H - 0.2 - r.p * r.depth; if (r.H < 1.9) { r.H = 1.9; r.p = (st.H - 2.1) / r.depth; } }
  }
}
export function plan(f) {
  const kind = kindOf(f); if (kind === 'laitos' || kind === 'koulu') return flat(f, kind);
  const r = rng(f.i * 977 + 13), st = STYLE[kind](r), rects = f.rects.map(q => ({ ...q })), P = start(f, kind, st);
  if (st.skin.brick) st.brick = 1;
  if (kind === 'lato' || kind === 'halli') st.H = Math.min(st.H, 2.6 + f.d * 0.13); if (f.w * f.d < 16) st.H = Math.min(st.H, 2.15);
  if (st.barn) st.barn = [st.barn[0], Math.min(st.barn[1], st.H - 0.5)];
  if (kind === 'halli' || kind === 'lato' || kind === 'navetta') { st.top = Math.min(st.top, st.H - 0.5); st.sill = Math.min(st.sill, st.top - 0.75); }
  wings(rects, st); const main = rects[0];
  // the long side towards the road or the yard is the front
  const road = nearRoad(f.x, f.z, 90, q => q.c !== 'path' && q.c !== 'track'), big = printsNear(f.x, f.z, 40).filter(o => o !== f).sort((a, b) => b.area - a.area)[0];
  const to = road && road.d < 45 ? road : big || road, l = to ? toLocal(f, to.x, to.z) : [0, 1]; P.front = l[1] >= 0 ? 'z1' : 'z0'; P.out = l[1] >= 0 ? 1 : -1;
  const peri = 2 * (f.w + f.d), cw = Math.max(1.15, Math.min(2.4, peri / 44)); st.cw = cw;
  rects.forEach((q, i) => {
    if (q.gone) return; const { ys, floors } = rowsOf(q.H, st);
    for (const [s, ry] of SIDES) {
      const vis = visible(rects, i, s); if (i && s === { z1: 'z0', z0: 'z1', x1: 'x0', x0: 'x1' }[q.dir]) continue;
      for (const [a, b] of vis.list) {
        const w = { m: mat(vis.ax + vis.ux * a, 0, vis.az + vis.uz * a, 0, ry), xs: edges(b - a, cw), ys, floors, holes: [], hide: vis.hide.map(e => [e[0] - a, e[1] - a]), skin: st.skin, side: s, rect: i, len: b - a };
        if (st.mono && !i && s === 'z0') w.ys = [...ys.slice(0, -1), q.H + 0.22 * (q.z1 - q.z0)];
        P.walls.push(w);
      }
      const gab = q.lean ? (s === 'x0' || s === 'x1') : s[0] === q.axis, seen = vis.list.reduce((n, e) => n + e[1] - e[0], 0);
      if (gab && seen > vis.len * 0.5) {
        const w = vis.len, p = q.lean ? q.p : st.roof.p, [ax, az, bx, bz] = sideEnds(q, s), mono = st.mono && i === 0;
        const up = q.lean ? (s === 'x1') === (q.dir === 'z1') ? 1 : -1 : mono ? (s === 'x1' ? 1 : -1) : 0; // which end is high
        const g = { m: mat((ax + bx) / 2, 0, (az + bz) / 2, 0, ry), w, y0: q.H, n: 2 * Math.max(1, Math.round(w / cw / 2)), skin: st.gskin || st.skin, side: s, rect: i, top: up ? x => (mono ? 0.22 : p) * (w / 2 + up * x) : x => p * (w / 2 - Math.abs(x)) };
        if (st.gable && !up && p * w / 2 > 2.1) gableWindow(g, st, p);
        else if (kind === 'lato' && !up && p * w / 2 > 1.7) gableWindow(g, { ...st, win: { kind: 'puoli', w: 0.7 } }, p);
        P.gables.push(g);
      }
    }
    addRoof(P, st, rects, q, i);
  });
  corners(P, rects, st);
  // doors first, then windows where there is room
  const face = P.walls.filter(w => w.side === P.front), porchWing = face.find(w => w.rect && !rects[w.rect].lean && w.len > 1.4 && w.len < 5.2), wall = porchWing || face.filter(w => w.rect === 0).sort((a, b) => b.len - a.len)[0] || P.walls[0];
  if (st.unit) { for (const w of face) { const n = Math.max(1, Math.round(w.len / st.unit)); for (let i = 0; i < n; i++) entry(P, w, (i + 0.28) / n, st, r); } }
  else if (st.garage && wall.len > 3) {
    const g = P.gables.find(q => q.side === 'x1' || q.side === 'x0'), narrow = f.w > f.d * 1.35, w = narrow && r() < 0.6 ? P.walls.find(q => q.side === (r() < 0.5 ? 'x1' : 'x0')) || wall : wall, n = w.len > 6.2 ? 2 : 1;
    for (let i = 0; i < n; i++) P.gates.push(openDoor(w, (i + 0.5) / n, 2.5, 2.1, 'nosto', st.garage, st.trim, st.brick)); if (g && f.area > 30) entry(P, P.walls.find(q => q.side === (w.side === 'x0' ? 'x1' : 'x0')) || wall, 0.7, { ...st, porch: 0 }, r);
  } else if (st.barn && wall.len > st.barn[0] + 1) {
    const ends = P.walls.filter(w => w.side[0] === 'x' && w.len > st.barn[0] + 1.4), many = kind === 'halli' ? Math.min(3, Math.floor(wall.len / 9) + 1) : 1;
    for (let i = 0; i < many; i++) P.gates.push(openDoor(wall, (i + 0.5) / many, ...st.barn, st.door[0], st.door[1], st.trim, st.brick)); if (ends[0] && kind !== 'navetta') P.gates.push(openDoor(ends[0], 0.5, ...st.barn, st.door[0], st.door[1], st.trim, st.brick)); if (wall.len > 14) entry(P, wall, 0.12, { ...st, door: ['lauta', st.door[1]], porch: 0 }, r);
  } else entry(P, wall, porchWing ? 0.5 : wall.len > 6 ? 0.36 + 0.28 * r() : 0.5, st, r);
  P.gates = P.gates.filter(Boolean); for (const g of P.gates) ramp(P, g);
  for (const w of P.walls) openWindows(w, st, r, st.few ? (w.side === P.front ? 0.75 : 0.4) : w.side === P.front ? 0.97 : 0.82);
  if (st.brick || st.metal) P.hard = !!st.brick;
  extras(P, st, rects, r); if (kind === 's90' || kind === 's70' || kind === 'uusi' || kind === 'mokki') terrace(P, st, main, r);
  return P;
}
function start(f, kind, st) {
  let lo = 1e9, hi = -1e9; const see = (x, z) => { const g = groundAt(...toWorld(f, x, z)); lo = Math.min(lo, g); hi = Math.max(hi, g); };
  f.outline.forEach((a, i) => { const b = f.outline[(i + 1) % f.outline.length]; see(a[0], a[1]); see((a[0] + b[0]) / 2, (a[1] + b[1]) / 2); });
  const y = hi + st.base.h * (hi - lo > 1 ? 0.5 : 1);
  return { f, kind, st, y, low: lo - y - 0.35, m: mat(f.x, y, f.z, 0, f.ang), walls: [], gables: [], roofs: [], stat: [], bits: [], doors: [], gates: [], ramps: [], boxes: [], steps: [] };
}
function gableWindow(g, st, p) {
  const w = Math.min(1.2, st.win.w), h = 1.1, y0 = g.y0 + (g.y0 > 2.75 ? 0.05 : 0.35), half = g.w / g.n; let k = 1; while (k * half * 2 < w + 0.25 && k < g.n / 2) k++;
  const x1 = k * half, y1 = y0 + h + 0.05; if (g.top(x1) < y1 - g.y0 + 0.05 || x1 * 2 < w) return;
  g.hole = { x0: -x1, x1, y0, y1: Math.round(y1 * 100) / 100, w, h, kind: st.win.kind === 'sivu' ? 'puoli' : st.win.kind, v: 1, trim: st.trim };
}
function addRoof(P, st, rects, q, i) {
  const R = st.roof, base = { l: R.l, c: R.c, trim: st.trim === 0x4a3323 ? 0x4a3323 : st.corner || st.trim, gutter: P.f.area > 40 && !st.barn ? (st.corner ? 0xe6e4dc : 0x3c3a38) : undefined, og: R.og, t: R.l === L.POIMU || P.f.area < 20 ? 0.08 : 0.13, under: st.skin.l === L.HARMAA || st.barn ? 0x8a7a68 : 0xddd8cc };
  if (st.mono && i === 0) { P.roofs.push({ ...base, mono: 1, m: mat(0, 0, q.z0), x0: q.x0 - R.og, x1: q.x1 + R.og, s: q.z1 - q.z0, y: q.H, p: 0.22, o: R.o }); return; }
  if (q.lean) { const s = q.dir === 'z1' ? 1 : -1; P.roofs.push({ ...base, mono: 1, back: 0, m: mat(q.cx, 0, s > 0 ? q.z1 - q.depth : q.z0 + q.depth, 0, s > 0 ? 0 : PI), x0: -(q.x1 - q.x0) / 2 - 0.2, x1: (q.x1 - q.x0) / 2 + 0.2, s: q.depth, y: q.H, p: q.p, o: R.o * 0.7 }); return; }
  if (i === 0) { P.roofs.push({ ...base, m: mat(0, 0, 0), x0: q.x0 - R.og, x1: q.x1 + R.og, s: q.z1, y: q.H, p: R.p, o: R.o }); return; }
  const w = q.axis === 'z' ? q.x1 - q.x0 : q.z1 - q.z0;
  if (q.axis === 'z') { const k = q.dir === 'z1' ? 1 : -1; P.roofs.push({ ...base, m: mat(q.cx, 0, 0, 0, k > 0 ? -PI / 2 : PI / 2), x0: q.H < st.H ? (k > 0 ? rects[0].z1 : -rects[0].z0) - 0.1 : 0.2, x1: (k > 0 ? q.z1 : -q.z0) + R.og, s: w / 2, y: q.H, p: R.p, o: R.o * 0.8, ends: [false, true] }); }
  else { const k = q.dir === 'x1'; P.roofs.push({ ...base, m: mat(0, 0, q.cz), x0: k ? rects[0].x1 - 0.1 : q.x0 - R.og, x1: k ? q.x1 + R.og : rects[0].x0 + 0.1, s: w / 2, y: q.H, p: R.p, o: R.o * 0.8, ends: k ? [false, true] : [true, false] }); }
}
function corners(P, rects, st) { // white boards up the outer corners, and the plinth
  const live = rects.filter(q => !q.gone);
  for (const q of live) {
    for (const [x, z, sx, sz] of [[q.x0, q.z0, -1, -1], [q.x1, q.z0, 1, -1], [q.x1, q.z1, 1, 1], [q.x0, q.z1, -1, 1]]) {
      if (live.some(o => o !== q && x + sx * 0.08 > o.x0 && x + sx * 0.08 < o.x1 && z + sz * 0.08 > o.z0 && z + sz * 0.08 < o.z1) || live.some(o => o !== q && ((x > o.x0 - 0.05 && x < o.x1 + 0.05 && z - sz * 0.2 > o.z0 && z - sz * 0.2 < o.z1 && z + sz * 0.1 > o.z0 && z + sz * 0.1 < o.z1)))) continue;
      if (st.corner) P.bits.push({ kind: 'post', at: [x + sx * 0.012, q.H / 2, z + sz * 0.012], half: [0.075, q.H / 2, 0.075], parts: [{ g: ubox(L.MAALI), m: scale(-sx * 0.055, 0, -sz * 0.055, 0.14, q.H, 0.14), c: color(st.corner) }], wood: st.corner, long: 1 });
    }
    const b = st.base, w = q.x1 - q.x0 - 0.06, d = q.z1 - q.z0 - 0.06, cx = (q.x0 + q.x1) / 2, cz = (q.z0 + q.z1) / 2;
    P.stat.push({ g: ubox(b.l), m: scale(cx, P.low / 2 - 0.005, cz, w, -P.low, d), c: color(b.c) }); P.stat.push({ g: ubox(L.SISA), m: scale(cx, 0.0, cz, w - 0.36, 0.03, d - 0.36), c: color(0x6b5a48) });
    P.boxes.push({ x: cx, z: cz, hx: w / 2, hz: d / 2, y0: P.low, y1: 0 });
  }
}
function entry(P, w, at, st, r) {
  const e = openDoor(w, at, 1.1, 2.1, st.door[0], st.door[1] || st.skin.c, st.trim, st.brick); if (!e) return;
  P.doors.push(e); const x = e.x, c = 0xb7b3aa, drop = Math.min(2.2, -P.low - 0.35), deck = st.porch === 'kuisti', wide = deck ? 2.4 : 1.4, deep = deck ? 1.7 : 1.1, M = w.m;
  const put = (g, m, co) => P.stat.push({ g, m: M.clone().multiply(m), c: color(co) }), n = Math.max(1, Math.ceil(drop / 0.17)); // steps
  if (drop > 0.08) {
    const la = deck ? L.SISA : L.RAPPAUS, co = deck ? 0xd8c8b0 : c; put(ubox(la), scale(x, -0.06 - drop / 2 - 0.1, deep / 2, wide, drop + 0.2, deep), co); P.steps.push({ m: M, x, z: deep / 2, hx: wide / 2, hz: deep / 2, y0: -drop - 0.2, y1: -0.06 });
    for (let i = 1; i < n; i++) { const y = -0.06 - i * 0.17, z = deep + (i - 0.5) * 0.3; put(ubox(la), scale(x, (y - drop - 0.2) / 2, z, wide * 0.75, y + drop + 0.2, 0.3), co); P.steps.push({ m: M, x, z, hx: wide * 0.375, hz: 0.15, y0: -drop - 0.2, y1: y }); }
  }
  if (r() < 0.7) P.stat.push({ g: lamp, m: M.clone().multiply(mat(x + 0.85, 1.85, 0)), c: color(0xffffff), loose: 1 });
  if (st.porch) porchRoof(P, st, M, x, wide + 0.3, deck ? deep + 0.15 : 1.0, deck);
}
function ramp(P, g) { // earth and gravel up to a big door
  const M = P.m.clone().multiply(g.w.m), v = new THREE.Vector3(), W2 = g.h.w / 2 + 0.35, run = z => { v.set(g.x, 0, z).applyMatrix4(M); return groundAt(v.x, v.z) - P.y; };
  let len = 2; while (len < 9 && -run(len) / len > 0.14) len += 0.5; const y1 = Math.min(-0.05, run(len) - 0.05), y0 = -0.03; if (y1 > -0.1) return;
  P.ramps.push({ m: g.w.m, x: g.x, w: W2, len, y0, y1 });
}
function porchRoof(P, st, M, x, w, d, posts) { // a lean-to over the door
  const R = st.roof, room = P.st.H - 0.12, p = Math.max(0.09, Math.min(0.24, (room - 2.2) / d)), y = Math.min(2.32, room - p * d); if (room < 2.25 && !posts) return;
  P.roofs.push({ l: R.l, c: R.c, trim: st.trim, under: 0xddd8cc, mono: 1, back: 0, t: 0.07, m: M.clone().multiply(mat(x, 0, 0)), x0: -w / 2, x1: w / 2, s: d, y, p, o: 0.25, small: 1 });
  if (posts) for (const k of [-1, 1]) P.bits.push({ kind: 'post', m: M.clone().multiply(mat(x + k * (w / 2 - 0.2), y / 2 - 0.05, d - 0.05)), half: [0.05, y / 2, 0.05], parts: [{ g: ubox(L.MAALI), m: scale(0, 0, 0, 0.1, y + 0.05, 0.1), c: color(st.trim) }], wood: st.trim, long: 1 });
}
function terrace(P, st, q, r) {
  if (r() < 0.35 || P.f.area < 50) return; const s = -P.out, w = Math.min(5.5, q.x1 * 1.1), d = 2.8, x = (r() - 0.5) * (q.x1 * 2 - w - 1), z = s > 0 ? q.z1 : q.z0, y = -0.08;
  if (P.walls.some(o => o.rect && o.side === (s > 0 ? 'z1' : 'z0'))) return;
  const M = mat(x, 0, z, 0, s > 0 ? 0 : PI), put = (g, m, c) => P.stat.push({ g, m: M.clone().multiply(m), c: color(c) });
  put(ubox(L.SISA), scale(0, y - 0.05, d / 2, w, 0.1, d), 0xe6d2b4); for (const a of [-1, 1]) for (const b of [0.15, d - 0.15]) put(ubox(L.PUU), scale(a * (w / 2 - 0.1), (P.low + y) / 2, b, 0.1, y - P.low, 0.1), 0xb09a80);
  P.steps.push({ m: M, x: 0, z: d / 2, hx: w / 2, hz: d / 2, y0: Math.min(P.low, y - 0.12), y1: y });
  for (const [a, b, c, e] of [[-w / 2, d, w / 2 - 1.2, d], [-w / 2, 0.1, -w / 2, d], [w / 2, 0.1, w / 2, d]]) {
    const len = Math.hypot(c - a, e - b), parts = [{ g: ubox(L.MAALI), m: scale(0, 0.45, 0, len, 0.05, 0.09), c: color(st.trim) }]; for (let i = 0; i <= Math.round(len / 0.16); i++) parts.push({ g: ubox(L.MAALI), m: scale(-len / 2 + len * i / Math.round(len / 0.16), 0, 0, 0.03, 0.9, 0.03), c: color(st.trim) });
    P.bits.push({ kind: 'rail', m: M.clone().multiply(mat((a + c) / 2, 0.4, (b + e) / 2, 0, -Math.atan2(e - b, c - a))), half: [len / 2, 0.47, 0.05], parts, wood: st.trim, rail: 1 });
  }
}
function extras(P, st, rects, r) {
  const q = rects[0], R = st.roof, ridge = q.H + q.z1 * R.p, house = P.f.area > 45 && !st.barn && !st.garage;
  if (st.chimney && !st.mono) {
    const x = (r() - 0.5) * q.x1, z = (r() < 0.5 ? -1 : 1) * Math.min(0.7, q.z1 * 0.2), h = 1.5, w = P.f.area > 60 ? 0.55 : 0.4, y = q.H + (q.z1 - Math.abs(z)) * R.p - 0.35, brick = r() < 0.65;
    P.bits.push({ kind: 'roof', at: [x, y, z], half: [w / 2, h / 2, w / 2], off: [0, h / 2, 0], parts: [{ g: chimneyShape(w, h, brick), m: mat(), c: color(brick ? 0xffffff : 0xded9ce) }], stone: brick ? 0x8d4433 : 0xcfc9bd, hp: 2 });
    if (house && r() < 0.6) P.bits.push({ kind: 'roof', at: [x, y + 0.9, z + (z > 0 ? 1 : -1) * (w / 2 + 0.04)], half: [0.1, 1.3, 0.1], off: [0, 1.3, 0], parts: [{ g: antenna, m: mat(0, 0, 0, 0, r() * 6), c: color(0xffffff) }], thin: 1, far: 1 });
    if (house && R.p < 1.1) { const sl = Math.hypot(1, R.p), n = Math.floor((q.z1 - Math.abs(z)) * sl / 0.35) - 1, a = Math.atan(R.p), s = z > 0 ? 1 : -1; if (n > 3) P.stat.push({ g: ladder(n), m: mat(x, q.H, s * q.z1, 0, s > 0 ? 0 : PI).multiply(mat(0, 0, 0, a)).multiply(mat(0, 0.13, -n * 0.35 / 2 - 0.1)), c: color(0xffffff), loose: 1 }); }
  }
  if (house && r() < 0.45) { const w = P.walls.filter(o => o.side[0] === 'x' && o.rect === 0)[0]; if (w) P.stat.push({ g: heatPump, m: w.m.clone().multiply(mat(Math.min(w.len - 1, w.len * 0.82), 0.75, 0)), c: color(0xffffff), loose: 1 }); }
  if (P.roofs[0].gutter !== undefined && !st.mono) for (const [x, k] of [[q.x0 + 0.12, 1], [q.x1 - 0.12, -1]]) { const z = k * q.z1; if (P.walls.some(w => w.rect && Math.abs(w.m.elements[14] - z) < 6 && rects[w.rect].z1 * k > q.z1 * 0.99 && x > rects[w.rect].x0 - 0.3 && x < rects[w.rect].x1 + 0.3)) continue; P.stat.push({ g: upipe, m: scale(x, q.H / 2 - 0.1, z + k * 0.07, 1, q.H, 1), c: color(P.roofs[0].gutter), loose: 1 }); }
  P.ridge = ridge;
}

/* ---------- flat-roofed institutions along the real outline ---------- */
function flat(f, kind) {
  const r = rng(f.i * 977 + 13), floors = kind === 'laitos' && f.area > 2000 ? 3 : f.area > 300 && kind !== 'koulu' ? 2 : 1, H = floors * 3.2 + 0.7, light = kind === 'koulu' ? { l: L.TIILI, c: 0xffffff } : f.area > 2000 ? { l: L.RAPPAUS, c: 0xf6f3ea } : pick(r, [{ l: L.RAPPAUS, c: 0xf0ead9 }, { l: L.KALKKI, c: 0xffffff }]);
  const st = { skin: light, brick: 1, H, sill: 0.9, top: 2.4, win: { kind: 'sivu', w: 2.1, gap: 0.9 }, base: { l: L.RAPPAUS, h: 0.3, c: 0xa9a6a0 }, door: ['raita', 0x35373a], trim: kind === 'koulu' ? WHITE : 0xe9e8e2, corner: 0, roof: { l: L.HUOPA, c: 0x4a4a4e } }, P = start(f, kind, st);
  P.hard = true; P.front = 'z1'; P.out = 1;
  const pts = f.outline.filter((p, i, a) => { const o = a[(i + a.length - 1) % a.length], n = a[(i + 1) % a.length], x1 = p[0] - o[0], z1 = p[1] - o[1], x2 = n[0] - p[0], z2 = n[1] - p[1]; return Math.abs(x1 * z2 - z1 * x2) / (Math.hypot(x1, z1) * Math.hypot(x2, z2) || 1) > 0.05; });
  // walk the outline so that the outside is on the wall's +z
  let a2 = 0; pts.forEach((p, i) => { const n = pts[(i + 1) % pts.length]; a2 += p[0] * n[1] - n[0] * p[1]; }); if (a2 > 0) pts.reverse();
  const ys = [0], fl = []; for (let i = 0; i < floors; i++) { ys.push(i * 3.2 + st.sill, i * 3.2 + st.top); fl.push([ys.length - 2, ys.length - 1]); } ys.push(H);
  const road = nearRoad(f.x, f.z, 120), l = road ? toLocal(f, road.x, road.z) : [0, 1]; let best = null;
  pts.forEach((p, i) => {
    const n = pts[(i + 1) % pts.length], dx = n[0] - p[0], dz = n[1] - p[1], len = Math.hypot(dx, dz), w = { m: mat(p[0], 0, p[1], 0, -Math.atan2(dz, dx)), xs: edges(len, 1.55), ys, floors: fl, holes: [], skin: st.skin, side: 'z1', rect: 0, len }; if (len < 0.4) return;
    P.walls.push(w); const mx = (p[0] + n[0]) / 2 - l[0], mz = (p[1] + n[1]) / 2 - l[1], s = Math.hypot(mx, mz) - len * 0.8; if (len > 5 && (!best || s < best.s)) best = { w, s };
  });
  if (best) { const e = openDoor(best.w, 0.5, 2.0, 2.4, 'raita', 0x3a3d40, st.trim, 1); if (e) P.gates.push(e); P.roofs.push({ l: L.HUOPA, c: 0x4a4a4e, trim: 0xe9e8e2, under: 0xe9e8e2, mono: 1, back: 0, t: 0.18, m: best.w.m.clone().multiply(mat(best.w.len / 2, 0, 0)), x0: -2.6, x1: 2.6, s: 2.6, y: 2.75, p: 0.02, o: 0.2, small: 1 }); for (const k of [-1, 1]) P.bits.push({ kind: 'post', m: best.w.m.clone().multiply(mat(best.w.len / 2 + k * 2.3, 1.2, 2.5)), half: [0.07, 1.55, 0.07], parts: [{ g: upipe, m: scale(0, 0, 0, 1.6, 3.1, 1.6), c: color(0xd8d8d2) }], stone: 0xd8d8d2 }); }
  for (const w of P.walls) openWindows(w, st, r, 0.95);
  for (const w of P.walls) { const a = w.m.clone().multiply(scale(w.len / 2, P.low / 2 + 0.01, -0.13, w.len, -P.low, 0.2)); P.stat.push({ g: ubox(L.RAPPAUS), m: a, c: color(st.base.c) }); }
  P.flat = { pts, y: H }; return P;
}
export { PRINTS };
