// Road signs: every plate drawn once on one big sheet, and the plates as shapes
import * as THREE from 'three';
import { L, shape } from './kyla-aine.js';

const SIZE = 2048;
const BLUE = '#14509b', WHITE = '#f6f6f2', YELLOW = '#f5c400', RED = '#c4161c', BLACK = '#111111';
const canvas = document.createElement('canvas');
canvas.width = canvas.height = SIZE;
const ctx = canvas.getContext('2d');
export const signTexture = new THREE.CanvasTexture(canvas);
signTexture.colorSpace = THREE.SRGBColorSpace;
signTexture.flipY = false;
signTexture.anisotropy = 8;

let px = 2, py = 2, row = 0;
const spots = new Map();
/** Room on the sheet for one plate; draw(ctx, w, h) paints it from its top left corner. */
function plate(key, w, h, draw) {
  let s = spots.get(key);
  if (s) return s;
  if (px + w + 4 > SIZE) { px = 2; py += row + 4; row = 0; }
  if (py + h > SIZE) { console.warn('kylttiarkki täynnä', key); return spots.values().next().value; }
  ctx.save(); ctx.translate(px, py); draw(ctx, w, h); ctx.restore();
  s = { u0: px / SIZE, v0: py / SIZE, u1: (px + w) / SIZE, v1: (py + h) / SIZE };
  px += w + 4; row = Math.max(row, h); spots.set(key, s); signTexture.needsUpdate = true;
  return s;
}
const font = (c, size) => { c.font = `600 ${size}px "Albert Sans", Arial, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle'; };
const round = (c, x, y, w, h, r) => { c.beginPath(); c.roundRect(x, y, w, h, r); };

/* ---------- plates: metres and picture ---------- */
const nameWidth = t => Math.round((0.3 + 0.088 * t.length) * 20) / 20;
const PLATES = {
  // street name: white on blue
  nimi: t => [nameWidth(t), 0.2, 'laatta', plate('n' + t, Math.round(nameWidth(t) * 340), 68, (c, w, h) => {
    c.fillStyle = BLUE; c.fillRect(0, 0, w, h); c.strokeStyle = WHITE; c.lineWidth = 3; round(c, 4, 4, w - 8, h - 8, 6); c.stroke();
    c.fillStyle = WHITE; font(c, 42); c.fillText(t, w / 2, h / 2 + 3, w - 26);
  })],
  // place name
  paikka: t => [0.55 + 0.17 * t.length, 0.5, 'laatta', plate('p' + t, Math.round((0.55 + 0.17 * t.length) * 170), 85, (c, w, h) => {
    c.fillStyle = BLUE; c.fillRect(0, 0, w, h); c.strokeStyle = WHITE; c.lineWidth = 3; round(c, 4, 4, w - 8, h - 8, 8); c.stroke();
    c.fillStyle = WHITE; font(c, 50); c.fillText(t, w / 2, h / 2 + 3, w - 30);
  })],
  rajoitus: v => [0.64, 0.64, 'kiekko', plate('r' + v, 160, 160, (c, w) => {
    c.fillStyle = RED; c.fillRect(0, 0, w, w); c.fillStyle = YELLOW; c.beginPath(); c.arc(w / 2, w / 2, w * 0.375, 0, 7); c.fill();
    c.fillStyle = BLACK; font(c, 82); c.fillText(v, w / 2, w / 2 + 6);
  })],
  // give way: a triangle standing on its point
  kolmio: () => [0.9, 0.78, 'kolmio', plate('kolmio', 180, 156, (c, w, h) => {
    c.fillStyle = RED; c.fillRect(0, 0, w, h); c.fillStyle = YELLOW; c.beginPath(); c.moveTo(w * 0.17, h * 0.115); c.lineTo(w * 0.83, h * 0.115); c.lineTo(w / 2, h * 0.79); c.fill();
  })],
  // priority road
  etuajo: () => [0.6, 0.6, 'salmiakki', plate('etuajo', 128, 128, (c, w) => {
    c.fillStyle = WHITE; c.fillRect(0, 0, w, w); c.fillStyle = YELLOW; round(c, 17, 17, w - 34, w - 34, 5); c.fill();
    c.strokeStyle = BLACK; c.lineWidth = 2; round(c, 4, 4, w - 8, w - 8, 7); c.stroke();
  })],
  // bus stop: black bus on yellow
  pysakki: () => [0.6, 0.6, 'laatta', plate('pysakki', 160, 160, (c, w) => {
    c.fillStyle = YELLOW; c.fillRect(0, 0, w, w); c.strokeStyle = BLACK; c.lineWidth = 4; round(c, 7, 7, w - 14, w - 14, 9); c.stroke();
    c.fillStyle = BLACK; round(c, 28, 48, 104, 56, 8); c.fill(); c.beginPath(); c.arc(54, 106, 12, 0, 7); c.arc(108, 106, 12, 0, 7); c.fill();
    c.fillStyle = YELLOW; for (let i = 0; i < 4; i++) c.fillRect(35 + i * 20, 57, 15, 19); c.fillRect(116, 57, 10, 32);
    c.beginPath(); c.arc(54, 106, 5, 0, 7); c.fill(); c.beginPath(); c.arc(108, 106, 5, 0, 7); c.fill();
  })],
};
const OUTLINE = {
  laatta: (w, h) => { const r = Math.min(0.03, h / 5), a = []; for (const [x, y, k] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (const t of [0, 0.5, 1]) { const g = (k + t) * Math.PI / 2; a.push([x * (w / 2 - r) + Math.cos(g) * r, y * (h / 2 - r) + Math.sin(g) * r]); } return a; },
  kiekko: w => Array.from({ length: 28 }, (_, i) => [Math.cos(i / 14 * Math.PI) * w / 2, Math.sin(i / 14 * Math.PI) * w / 2]),
  kolmio: (w, h) => { const a = [], r = 0.05; for (const [x, y, g] of [[w / 2 - r * 1.75, h / 2 - r, -30], [-w / 2 + r * 1.75, h / 2 - r, 90], [0, -h / 2 + r * 2, 210]]) for (const t of [0, 40, 80, 120]) { const b = (g + t) * Math.PI / 180; a.push([x + Math.cos(b) * r, y + Math.sin(b) * r]); } return a; },
  salmiakki: w => { const a = [], r = 0.04; for (let k = 0; k < 4; k++) for (const t of [-45, 0, 45]) { const g = k * Math.PI / 2, b = g + t * Math.PI / 180, d = w / Math.SQRT2 - r * Math.SQRT2; a.push([Math.cos(g) * d + Math.cos(b) * r, Math.sin(g) * d + Math.sin(b) * r]); } return a; },
};
const GREY = [0.34, 0.35, 0.36];
/** A sheet-metal plate centred on the origin, picture towards +z (and -z when two-sided). */
export function signPlate(kind, text, both) {
  const [w, h, form, uv] = PLATES[kind](text);
  const g = shape(`kyltti${kind}${text ?? ''}${both ? 2 : 1}`, s => {
    const o = OUTLINE[form](w, h), t = 0.008, turn = form === 'salmiakki';
    const at = (x, y) => { // where on the sheet a point of the plate is
      let a = x / w, b = y / h; if (turn) { a = (x + y) / Math.SQRT2 / w; b = (y - x) / Math.SQRT2 / w; }
      return [uv.u0 + (uv.u1 - uv.u0) * (a + 0.5), uv.v1 - (uv.v1 - uv.v0) * (b + 0.5)];
    };
    const mirror = (x, y) => at(-x, y);
    for (let i = 1; i + 1 < o.length; i += 2) {
      const f = [o[0], o[i], o[i + 1], o[Math.min(i + 2, o.length - 1)]];
      s.quad(...f.map(p => [p[0], p[1], t]), L.KYLTTI, undefined, f.map(p => at(...p)));
      const b = [f[0], f[3], f[2], f[1]];
      if (b[1] === b[2]) b[1] = b[0];
      s.quad(...b.map(p => [p[0], p[1], -t]), both ? L.KYLTTI : L.SILEA, both ? undefined : GREY, both ? b.map(p => mirror(...p)) : b);
    }
    o.forEach((p, i) => { const q = o[(i + 1) % o.length]; s.quad([p[0], p[1], t], [p[0], p[1], -t], [q[0], q[1], -t], [q[0], q[1], t], L.SILEA, GREY, [[0, 0], [0, 0.01], [0.1, 0.01], [0.1, 0]]); });
  });
  return { g, w, h };
}
