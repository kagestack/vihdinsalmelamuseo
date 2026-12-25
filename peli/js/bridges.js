// Bridges over the river and the larger streams: deck, beams, abutments and steel railings.
import * as THREE from 'three';
import { mergeGeometries } from 'three';
import { withGI, tex, M } from './core.js';
import { W, R, GR, grp, mat } from './world.js';
import { box } from './geo.js';
import { BRIDGES, groundAt } from './land.js';

export function buildBridges(scene) {
  const concrete = [], steel = [], decks = { true: [], false: [] }, G = grp(GR.STATIC, 0xffff);
  for (const { road, a, b, half } of BRIDGES) {
    const dx = b[0] - a[0], dz = b[2] - a[2], len = Math.hypot(dx, dz), wide = road.kind.hw + 0.5, yaw = Math.atan2(dx, dz), tilt = -Math.atan2(b[1] - a[1], len);
    const at = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(tilt, yaw, 0, 'YXZ')).setPosition((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    const put = (list, g, x, y, z) => list.push(g.applyMatrix4(mat(x, y, z)).applyMatrix4(at)), q = new THREE.Quaternion().setFromRotationMatrix(at);
    const solid = (hx, hy, hz, x, y, z) => { const p = new THREE.Vector3(x, y, z).applyMatrix4(at); return W.phys.createCollider(R.ColliderDesc.cuboid(hx, hy, hz).setTranslation(p.x, p.y, p.z).setRotation(q).setFriction(0.9).setCollisionGroups(G)); };
    const L = len + 1.2, plate = new THREE.PlaneGeometry(road.kind.hw * 2, L, 1, 6).rotateX(-Math.PI / 2), uv = plate.attributes.uv, p = plate.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) * 0.5, p.getZ(i) * 0.5); put(decks[road.paved], plate, 0, 0.012, 0);
    put(concrete, box(wide * 2 + 0.3, 0.42, L, { c: 0.02 }), 0, -0.215, 0); solid(wide + 0.15, 0.3, L / 2, 0, -0.3, 0);
    for (const s of [-1, 1]) {
      put(concrete, box(0.3, 0.2, L, { c: 0.02 }), s * wide, 0.09, 0);
      put(concrete, box(0.34, 0.55, L, { c: 0.02 }), s * (wide - 1), -0.6, 0);
      put(concrete, box(wide * 2, 2.6, 0.5, { c: 0.02 }), 0, -1.6, s * (half - 0.7));
      const n = Math.max(3, Math.round(L / 1.9)); for (let i = 0; i <= n; i++) put(steel, box(0.07, 1.0, 0.07, { c: 0.008 }), s * wide, 0.62, (i / n - 0.5) * (L - 0.3));
      for (const y of [0.45, 0.72]) put(steel, box(0.035, 0.05, L - 0.2, { c: 0.008 }), s * wide, y, 0); put(steel, box(0.075, 0.06, L, { c: 0.012 }), s * wide, 1.13, 0);
      solid(0.09, 0.6, L / 2, s * wide, 0.6, 0);
    }
  }
  const tone = (m, c) => { const o = withGI(m.clone(), { key: 'silta' }); o.color.set(c); return o; };
  const add = (list, m) => { if (!list.length) return; const o = new THREE.Mesh(mergeGeometries(list), m); o.castShadow = o.receiveShadow = true; scene.add(o); };
  add(concrete, tone(M.rappaus, 0x9a968c)); add(steel, withGI(new THREE.MeshStandardMaterial({ color: 0x8f979b, roughness: 0.55, metalness: 0.6 }), { key: 'silta', metal: 1 }));
  for (const [paved, n] of [[true, 'asfaltti'], [false, 'sora']]) add(decks[paved], withGI(new THREE.MeshStandardMaterial({ map: tex(n + '_c.webp'), normalMap: tex(n + '_n.webp', false), roughness: 0.9 }), { key: 'silta' }));
}
