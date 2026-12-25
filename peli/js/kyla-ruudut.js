// Draws the small things square by square, and turns those close to the car or the player into real ones
import * as THREE from 'three';
import { M } from './core.js';
import { W, removeEnt } from './world.js';
import { Shape } from './kyla-aine.js';
import { kind, raise } from './kyla-tavarat.js';
import { groundAt } from './kyla-kartta.js';

const E = new THREE.Euler(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1);
/** Height and tilt on the ground; upright things stay upright. */
function settle(e) {
  if (e.y !== undefined) return; const k = kind(e.name), c = Math.cos(e.ry), s = Math.sin(e.ry);
  if (e.lift !== undefined) { e.y = e.lift; return; }
  e.y = groundAt(e.x, e.z); if (e.big) return; if (k.o.fixed && !e.follow) { if (e.base) e.y += 0.05; return; }
  const r = Math.min(1.6, k.r * 0.7), at = (x, z) => groundAt(e.x + x * c + z * s, e.z - x * s + z * c), l = at(-r, 0), n = at(r, 0), b = at(0, -r), f = at(0, r);
  e.rz = Math.atan((n - l) / (2 * r)); if (!e.follow) { e.rx = -Math.atan((f - b) / (2 * r)); e.y = Math.max(e.y, (l + n) / 2, (f + b) / 2) + 0.01; }
}
const matrix = e => new THREE.Matrix4().compose(P.set(e.x, e.y, e.z), Q.setFromEuler(E.set(e.rx || 0, e.ry, e.rz || 0, 'YXZ')), ONE);

/* ---------- wires ---------- */
const HOOKS = [[[0, 7.86, 0.2]], [[-0.65, 8.3, 0], [0.65, 8.3, 0], [0, 8.72, 0]], [[0, 7.7, 0.12]]], SEG = 8;
function hook(e, kindOf, i) {
  if (e.wires === undefined) return [e.x, e.y, e.z]; settle(e); const [x, y, z] = HOOKS[kindOf][i], c = Math.cos(e.ry), s = Math.sin(e.ry);
  const down = e.gone ? 7.6 : 0; return [e.x + x * c + z * s, e.y + Math.max(0.06, y - down * 1.02), e.z - x * s + z * c];
}
function hang(w, i, A, o) { // one wire as line pieces
  let a = hook(w.a, w.kind, i), b = hook(w.b, w.kind, i); if (w.kind === 1 && i < 2) { const c = hook(w.b, 1, 1 - i); if (Math.hypot(a[0] - c[0], a[2] - c[2]) + 0.01 < Math.hypot(a[0] - b[0], a[2] - b[2])) b = c; }
  const l = Math.hypot(a[0] - b[0], a[2] - b[2]), loose = w.a.gone || w.b.gone, sag = (loose ? 0.12 : 0.02) * l + 0.0002 * l * l; let p = null;
  for (let k = 0; k <= SEG; k++) { const t = k / SEG, x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t; let y = a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t); if (loose) y = Math.max(y, groundAt(x, z) + 0.05); if (p) { A.set(p, o); A.set([x, y, z], o + 3); o += 6; } p = [x, y, z]; }
  return o;
}
let lineMat;

/* ---------- squares ---------- */
export class Square {
  constructor(size, reach) { this.size = size; this.reach = reach; this.items = []; this.wires = []; this.on = false; this.mesh = []; this.x0 = this.z0 = 1e9; this.x1 = this.z1 = -1e9; }
  add(e) { this.items.push(e); e.square = this; this.x0 = Math.min(this.x0, e.x); this.x1 = Math.max(this.x1, e.x); this.z0 = Math.min(this.z0, e.z); this.z1 = Math.max(this.z1, e.z); }
  dist(x, z) { return Math.hypot(Math.max(this.x0 - x, 0, x - this.x1), Math.max(this.z0 - z, 0, z - this.z1)); }
  *bake(scene) {
    const s = new Shape(), leaf = new Shape(); let n = 0;
    for (const e of this.items) {
      settle(e); const k = kind(e.name), m = matrix(e), a = s.I.length, b = leaf.I.length; s.add(k.g, m); if (k.leaf) leaf.add(k.leaf, m); e.span = [a, s.I.length - a, b, leaf.I.length - b];
      n += k.g.attributes.position.count; if (n > 1500) { n = 0; yield; }
    }
    const mk = (sh, mat) => { const g = sh.done(); g.computeBoundingSphere(); const m = new THREE.Mesh(g, mat); m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = true; m.full = g.index.array.slice(); m.visible = false; scene.add(m); return m; };
    if (s.count) this.mesh.push(mk(s, M.kyla)); else this.mesh.push(null); yield; this.mesh.push(leaf.count ? mk(leaf, M.kylaL) : null);
    if (this.wires.length) { this.lines(scene); yield; }
    for (const e of this.items) if (e.gone || e.real) this.hide(e, true); for (const m of this.mesh) if (m) m.visible = true; this.on = true;
  }
  lines(scene) {
    let n = 0; for (const w of this.wires) n += HOOKS[w.kind].length; const A = new Float32Array(n * SEG * 6), g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(A, 3));
    lineMat ||= new THREE.LineBasicMaterial({ color: 0x15171a, transparent: true, opacity: 0.85 }); this.rope = new THREE.LineSegments(g, lineMat); this.rope.matrixAutoUpdate = false; this.string(); g.computeBoundingSphere(); this.rope.renderOrder = 2; scene.add(this.rope);
  }
  string() { const a = this.rope.geometry.attributes.position; let o = 0; for (const w of this.wires) for (let i = 0; i < HOOKS[w.kind].length; i++) o = hang(w, i, a.array, o); a.needsUpdate = true; }
  drop() { for (const m of [...this.mesh, this.rope]) if (m) { m.removeFromParent(); m.geometry.dispose(); } this.mesh = []; this.rope = null; this.on = false; }
  hide(e, off) { // take one thing out of the merged picture, or put it back
    if (!this.mesh.length || !e.span) return;
    [0, 1].forEach(k => { const m = this.mesh[k], [a, n] = [e.span[k * 2], e.span[k * 2 + 1]]; if (!m || !n) return; const ix = m.geometry.index; off ? ix.array.fill(0, a, a + n) : ix.array.set(m.full.subarray(a, a + n), a); ix.addUpdateRange(a, n); ix.needsUpdate = true; });
  }
  shadows(on) { for (const m of this.mesh) if (m) m.castShadow = on; }
}

/* ---------- the real ones ---------- */
export const real = new Set();
const dropProp = e => { const i = W.props.indexOf(e); if (i >= 0) { W.props[i] = W.props[W.props.length - 1]; W.props.pop(); } };
export function awaken(e) {
  settle(e); e.real = raise(e); e.cut = () => { e.gone = true; if (e.wires) for (const s of new Set(e.wires.flatMap(w => [w.square]))) if (s?.rope) s.string(); }; real.add(e); e.square.hide(e, true);
}
/** Still where it was put? */
const calm = e => { const r = e.real; if (!r.alive) return false; if (r.fixed) return true; const t = r.body.translation(), q = r.body.rotation(), m = Q.setFromEuler(E.set(e.rx || 0, e.ry, e.rz || 0, 'YXZ')); return Math.hypot(t.x - e.x, t.y - e.y, t.z - e.z) < 0.25 && Math.abs(q.x * m.x + q.y * m.y + q.z * m.z + q.w * m.w) > 0.996; };
/** Far enough: back into the picture, or remembered as knocked away. True when done. */
export function rest(e, d) {
  if (e.real.alive && !e.gone) { if (calm(e)) { removeEnt(e.real); dropProp(e.real); e.real = null; real.delete(e); e.square.hide(e, false); return true; } if (d < 110) return false; removeEnt(e.real); }
  e.gone = true; dropProp(e.real); e.real = null; real.delete(e); return true;
}
/** After resetWorld, which has already put back the real ones. */
export function restore(list) {
  const strings = new Set();
  for (const e of list) { if (!e.gone) continue; e.gone = false; if (e.stump) { W.phys.removeCollider(e.stump, false); e.stump = null; } if (!e.real) e.square.hide(e, false); for (const w of e.wires || []) strings.add(w.square); }
  for (const s of strings) if (s?.rope) s.string();
}
