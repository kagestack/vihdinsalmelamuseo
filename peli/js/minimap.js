// The round map in the corner, the big map on key M and the name of the road one is on.
import { K } from './kartta.js';
import { ROADS, DRIVE, STREAMS, roadAt } from './land.js';

// north in game axes, see `origin` in kartta.json
const TURN = K.origin.rot * Math.PI / 180, NX = Math.cos(TURN), NZ = Math.sin(TURN);
const C = {
  land: '#ece4cb', field: '#f3dd98', forest: '#c3d0a2', wet: '#cfd8c0', yard: '#e6d5b8', water: '#8fb8cc', shore: '#5f8ba3',
  main: '#a8432c', road: '#fffdf6', edge: '#6b5a48', house: '#3b2a22', museum: '#b3261a' };

/* ---------- drawing the land in game metres ---------- */
const area = list => {
  const p = new Path2D();
  for (const rings of list) for (const r of rings) { p.moveTo(r[0], r[1]); for (let i = 2; i < r.length; i += 2) p.lineTo(r[i], r[i + 1]); p.closePath(); }
  return p;
};
const lines = list => { const p = new Path2D(); for (const l of list) for (let i = 0; i < l.length; i += 3) i ? p.lineTo(l[i], l[i + 2]) : p.moveTo(l[i], l[i + 2]); return p; };
let paths;
function makePaths() {
  const of = (...c) => lines(ROADS.filter(r => c.includes(r.cls) && !r.kind.trail).map(r => r.p));
  paths = {
    fields: area(K.fields), forest: area(K.forest), wet: area(K.wetland), yard: area(K.residential), water: area(K.water.map(w => w.r)),
    houses: area(K.buildings.map(b => [b.p])), streams: lines(STREAMS), river: K.streams.filter(s => s.c === 'river').map(s => s.p),
    big: of('trunk'), mid: of('tertiary', 'unclassified'), small: of('residential'), tiny: of('service', 'track', 'unknown'), trail: lines(ROADS.filter(r => r.kind.trail && r !== DRIVE).map(r => r.p)) };
  const p = new Path2D(); for (const l of paths.river) for (let i = 0; i < l.length; i += 2) i ? p.lineTo(l[i], l[i + 1]) : p.moveTo(l[i], l[i + 1]); paths.river = p;
}
/** c has a transform from game metres already; px: metres per pixel. */
function paint(c, px) {
  if (!paths) makePaths();
  const { fields, forest, wet, yard, water, houses, streams, river, big, mid, small, tiny, trail } = paths, w = (m, min) => Math.max(m, min * px);
  c.lineJoin = c.lineCap = 'round'; const fill = (p, s) => { c.fillStyle = s; c.fill(p, 'evenodd'); }, line = (p, s, l) => { c.strokeStyle = s; c.lineWidth = l; c.stroke(p); };
  fill(forest, C.forest); fill(yard, C.yard); fill(fields, C.field); fill(wet, C.wet); line(streams, C.water, w(2, 0.8)); line(river, C.water, w(9, 1.4)); fill(water, C.water); line(water, C.shore, 0.8 * px);
  if (px < 3) { c.setLineDash([4 * px, 4 * px]); line(trail, C.edge, 0.9 * px); c.setLineDash([]); }
  line(tiny, C.edge, w(2.6, 1) + (px < 3 ? 1.4 * px : 0)); if (px < 3) line(tiny, C.road, w(2.6, 1));
  for (const [p, m, min, tone] of [[small, 5, 2, C.road], [mid, 6, 2.6, C.road], [big, 10, 3.6, C.main]]) { line(p, C.edge, w(m, min) + 1.6 * px); line(p, tone, w(m, min)); }
  fill(houses, C.house); fill(area([K.buildings.find(b => inside(b.p, 0, 2))?.p].filter(Boolean).map(p => [p])), C.museum);
}
function inside(p, x, z) { let o = false; for (let i = 0, n = p.length; i < n; i += 2) { const ax = p[i], az = p[i + 1], bx = p[(i + 2) % n], bz = p[(i + 3) % n]; if (az > z !== bz > z && x < ax + (bx - ax) * (z - az) / (bz - az)) o = !o; } return o; }

function arrow(c, x, y, a, s) { c.save(); c.translate(x, y); c.rotate(a); c.beginPath(); c.moveTo(0, -s); c.lineTo(s * 0.68, s * 0.8); c.lineTo(0, s * 0.42); c.lineTo(-s * 0.68, s * 0.8); c.closePath(); c.fillStyle = '#c9301c'; c.strokeStyle = '#fff'; c.lineWidth = s * 0.24; c.lineJoin = 'round'; c.stroke(); c.fill(); c.restore(); }

const KEY = ['Oravalantie', 'Porintie', 'Hopeaniementie', 'Veikkolantie', 'Oinasjoentie', 'Mustiontie', 'Hynnäläntie', 'Hiidenlinnantie', 'Ratilantie']; // names that must fit on the big map

/* ---------- the page ---------- */
const CSS = `#kartta { position: absolute; right: 24px; top: 22px; width: 184px; text-align: center; }
#kartta canvas { display: block; width: 184px; height: 184px; border-radius: 50%; box-shadow: 0 0 0 4px var(--paperi), 0 0 0 5px rgb(42 19 13 / .5), 0 8px 26px rgb(0 0 0 / .35); }
#nopeus { margin-top: 14px; font-size: 15px; } #nopeus b { font: 400 28px/1 "Young Serif", serif; font-variant-numeric: tabular-nums; margin-right: 4px; } [data-tila=jalan] #nopeus { visibility: hidden; }
#tie { position: absolute; left: 0; right: 0; bottom: 64px; text-align: center; font: 400 30px/1.2 "Young Serif", serif; opacity: 0; transform: translateY(6px); transition: opacity .4s, transform .4s; } #tie.on { opacity: 1; transform: none; }
#isokartta { position: fixed; inset: 0; display: none; place-items: center; background: rgb(24 12 8 / .55); } .pelissa #isokartta.on { display: grid; }
#isokartta canvas { width: min(92vh, 94vw); height: min(92vh, 94vw); border-radius: 4px; box-shadow: 0 0 0 8px var(--paperi), 0 24px 60px rgb(0 0 0 / .5); }`;
const el = (tag, id, parent, html = '') => { const e = document.createElement(tag); if (id) e.id = id; e.innerHTML = html; parent.append(e); return e; };

const VIEW = 170, CHUNK = 620, DENSE = 2; // metres from the centre to the rim, size of the painted piece, its pixels per metre
export class MiniMap {
  constructor() {
    el('style', '', document.head).textContent = CSS; const hud = document.querySelector('#hud'), box = el('div', 'kartta', hud);
    this.small = el('canvas', '', box); this.small.width = this.small.height = 368; this.speed = el('p', 'nopeus', box, '<b>0</b>km/h').firstChild; this.sign = el('p', 'tie', hud);
    this.big = el('div', 'isokartta', document.body); this.sheet = el('canvas', '', this.big); this.piece = document.createElement('canvas'); this.piece.width = this.piece.height = CHUNK * DENSE;
    this.at = { x: 1e9, z: 0 }; this.t = 0; this.road = null; this.since = 0; this.shown = 0; this.open = false;
  }
  toggle() { this.open = !this.open; this.big.classList.toggle('on', this.open); if (this.open && !this.whole) this.paintWhole(); this.t = 1; }
  /** x, z, heading (as atan2(dx, dz)), speed in m/s; about 15 times a second is enough and the map sees to that. */
  step(x, z, heading, speed, dt) {
    if ((this.t += dt) < 0.066) return; const past = this.t; this.t = 0; this.name(x, z, past); this.speed.textContent = Math.round(Math.abs(speed) * 3.6);
    if (Math.hypot(x - this.at.x, z - this.at.z) > CHUNK / 2 - VIEW - 8) { // paint a new piece of land
      const c = this.piece.getContext('2d'); this.at = { x, z }; c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = C.land; c.fillRect(0, 0, 1e4, 1e4); c.setTransform(DENSE, 0, 0, DENSE, (CHUNK / 2 - x) * DENSE, (CHUNK / 2 - z) * DENSE); paint(c, 0.92);
    }
    const c = this.small.getContext('2d'), n = this.small.width, k = n / 2 / VIEW / DENSE;
    c.setTransform(1, 0, 0, 1, 0, 0); c.fillStyle = C.land; c.fillRect(0, 0, n, n); c.translate(n / 2, n / 2); c.rotate(Math.PI + heading); c.scale(k, k); c.translate((this.at.x - CHUNK / 2 - x) * DENSE, (this.at.z - CHUNK / 2 - z) * DENSE); c.drawImage(this.piece, 0, 0); // forward is up
    c.setTransform(1, 0, 0, 1, 0, 0); const a = heading - Math.atan2(NX, NZ), nx = n / 2 + Math.sin(a) * n * 0.425, ny = n / 2 - Math.cos(a) * n * 0.425; c.fillStyle = 'rgb(42 19 13 / .82)'; c.beginPath(); c.arc(nx, ny, 17, 0, 7); c.fill(); c.fillStyle = '#fff'; c.font = '700 22px "Albert Sans", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('P', nx, ny + 1); arrow(c, n / 2, n / 2, 0, 17);
    if (this.open) this.drawBig(x, z, heading);
  }
  /** Show the road's name when one has been on it for a moment. */
  name(x, z, dt) {
    const r = roadAt(x, z), n = r.edge < 0.6 ? r.road.name : null;
    if (n !== this.road) { this.road = n; this.since = 0; } else this.since += dt;
    if (n && n !== this.last && this.since > 0.35) { this.last = n; this.sign.textContent = n; this.sign.classList.add('on'); this.shown = 3; }
    if (this.shown > 0 && (this.shown -= dt) <= 0) this.sign.classList.remove('on');
  }
  /* the big map: north is up */
  paintWhole() {
    const n = this.n = Math.min(1800, Math.round(Math.min(innerHeight * 0.92, innerWidth * 0.94) * Math.min(2, devicePixelRatio))), [x0, z0, x1, z1] = K.rect, corners = [[x0, z0], [x1, z0], [x0, z1], [x1, z1]].map(([x, z]) => [z * NX - x * NZ, x * NX + z * NZ]);
    const E = corners.map(c => c[0]), N = corners.map(c => c[1]), size = Math.max(Math.max(...E) - Math.min(...E), Math.max(...N) - Math.min(...N)) * 1.03; this.k = n / size; this.e = (Math.max(...E) + Math.min(...E)) / 2; this.m = (Math.max(...N) + Math.min(...N)) / 2;
    const w = this.whole = document.createElement('canvas'), c = w.getContext('2d'), k = this.k; w.width = w.height = this.sheet.width = this.sheet.height = n; c.fillStyle = C.land; c.fillRect(0, 0, n, n);
    c.setTransform(-NZ * k, -NX * k, NX * k, -NZ * k, n / 2 - this.e * k, n / 2 + this.m * k); paint(c, 1 / k);
    const veil = new Path2D(); veil.rect(-2e4, -2e4, 4e4, 4e4); veil.rect(x0, z0, x1 - x0, z1 - z0); c.fillStyle = 'rgb(236 228 203 / .72)'; c.fill(veil, 'evenodd'); c.strokeStyle = 'rgb(107 90 72 / .6)'; c.lineWidth = 1.5 / k; c.setLineDash([9 / k, 7 / k]); c.strokeRect(x0, z0, x1 - x0, z1 - z0); c.setLineDash([]); c.setTransform(1, 0, 0, 1, 0, 0); this.write(c, n);
  }
  spot(x, z) { return [(z * NX - x * NZ - this.e) * this.k + this.n / 2, this.n / 2 - (x * NX + z * NZ - this.m) * this.k]; }
  write(c, n) {
    const f = n / 1000, taken = [], text = (t, x, y, a, size, color, font = '600', face = '"Albert Sans", sans-serif') => { c.save(); c.translate(x, y); c.rotate(a); c.font = `${font} ${size * f}px ${face}`; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineWidth = 3.4 * f; c.lineJoin = 'round'; c.strokeStyle = 'rgb(247 241 227 / .9)'; c.strokeText(t, 0, 0); c.fillStyle = color; c.fillText(t, 0, 0); c.restore(); };
    const water = (t, x, z, s) => text(t, ...this.spot(x, z), 0, s, '#2f5f7a', 'italic 400', '"Young Serif", serif'); water('Hiidenvesi', -330, -610, 25); water('Oravalanlampi', -500, 880, 15); water('Oinasjoki', -2520, 60, 14);
    const [mx, my] = this.spot(0, 0); for (const d of [-50, -25, 0, 25, 50]) taken.push([mx + d * f, my - 14 * f]); c.fillStyle = C.museum; c.strokeStyle = '#fff'; c.lineWidth = 2.5 * f; c.beginPath(); c.arc(mx, my, 7 * f, 0, 7); c.fill(); c.stroke(); text('Salmelan museo', mx, my - 18 * f, 0, 17, C.museum, '700');
    const longest = new Map(), size = r => { let l = 0; for (let i = 3; i < r.p.length; i += 3) l += Math.hypot(r.p[i] - r.p[i - 3], r.p[i + 2] - r.p[i - 1]); return l; };
    for (const r of ROADS) { if (!r.name || r.kind.trail) continue; const l = size(r); if (!longest.has(r.name) || longest.get(r.name).l < l) longest.set(r.name, { r, l }); }
    for (const [name, { r, l }] of [...longest].sort((a, b) => KEY.includes(b[0]) - KEY.includes(a[0]) || b[1].l - a[1].l)) { // names of roads along the middle of their longest piece
      const p = r.p, i = Math.floor(p.length / 6) * 3, [x, y] = this.spot(p[i], p[i + 2]), a = this.spot(p[Math.max(0, i - 24)], p[Math.max(0, i - 24) + 2]), j = Math.min(p.length - 3, i + 24), b = this.spot(p[j], p[j + 2]); let t = Math.atan2(b[1] - a[1], b[0] - a[0]); if (t > Math.PI / 2) t -= Math.PI; if (t < -Math.PI / 2) t += Math.PI;
      const [x0, z0, x1, z1] = K.rect, half = name.length * 3.3 * f, spots = [-1, -0.5, 0, 0.5, 1].map(d => [x + Math.cos(t) * half * d, y + Math.sin(t) * half * d]); if (l < 100 || p[i] < x0 || p[i] > x1 || p[i + 2] < z0 || p[i + 2] > z1 || spots.some(s => taken.some(q => Math.hypot(q[0] - s[0], q[1] - s[1]) < 15 * f))) continue;
      taken.push(...spots); text(name === 'Porintie' ? 'Porintie 2' : name, x + Math.sin(t) * 9 * f, y - Math.cos(t) * 9 * f, t, l > 700 ? 14 : 12, '#2a130d');
    }
    const cx = n - 46 * f, cy = 62 * f; c.fillStyle = '#2a130d'; c.beginPath(); c.moveTo(cx, cy - 30 * f); c.lineTo(cx + 10 * f, cy + 8 * f); c.lineTo(cx, cy); c.lineTo(cx - 10 * f, cy + 8 * f); c.fill(); text('P', cx, cy + 24 * f, 0, 18, '#2a130d', '700');
    const len = 500 * this.k; c.fillRect(34 * f, n - 40 * f, len, 3 * f); text('500 m', 34 * f + len / 2, n - 54 * f, 0, 14, '#2a130d');
  }
  drawBig(x, z, heading) { const c = this.sheet.getContext('2d'); c.drawImage(this.whole, 0, 0); arrow(c, ...this.spot(x, z), Math.atan2(NX, NZ) - heading, 13 * this.n / 1000); }
}
