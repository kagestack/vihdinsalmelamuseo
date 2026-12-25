// Puts the outdoor world together and keeps it around the camera, the car and the player.
import * as THREE from 'three';
import { K } from './kartta.js';
import { buildGroundMaps, groundMaterial, updateRoadMaps, uni } from './ground.js';
import { terrain, updateTerrain, settleTerrain, updateFields, farHills } from './terrain.js';
import { buildGrass, updateHeightMap } from './grass.js';
import { buildBridges } from './bridges.js';
import { buildWater, hillMaterial } from './water.js';
import { buildForest, updateForest, updateTrunks } from './forest.js';

// haze: bluish near, the colour of the horizon far away
THREE.ShaderChunk.fog_fragment = `#ifdef USE_FOG
  float fogFactor=1.-exp(-pow(vFogDepth*fogDensity,1.25)); vec3 haze=mix(fogColor*vec3(.52,.64,.82),fogColor,smoothstep(.1,.95,fogFactor)); gl_FragColor.rgb=mix(gl_FragColor.rgb,haze,fogFactor);
#endif`;

export async function buildLandscape(scene, renderer, q) {
  scene.fog = new THREE.FogExp2(new THREE.Color(1.38, 1.5, 1.56), 1 / 3600);
  await buildGroundMaps(renderer, q); terrain.material = groundMaterial(); scene.add(terrain.group);
  const hills = new THREE.Mesh(farHills(), hillMaterial()); hills.frustumCulled = false; scene.add(hills); buildWater(scene);
  buildGrass(scene, q); buildBridges(scene); await buildForest(scene, renderer, q);
}
let first = true;
/** Every frame, before drawing. */
export function updateLandscape(cam) {
  const far = first || !uni.last || cam.position.distanceTo(uni.last) > 60; first = false; (uni.last ||= new THREE.Vector3()).copy(cam.position);
  if (far) settleTerrain(cam); else updateTerrain(cam, 1);
  updateRoadMaps(cam, far); updateHeightMap(cam); updateForest(cam);
}
/** Before every physics step: ground under the car, ahead of it, and under the player. */
export function updatePhysics(car, player) {
  const c = car.b.translation(), v = car.b.linvel(), p = player.b.translation(), at = [{ x: c.x, z: c.z, r: 26 }, { x: c.x + v.x * 1.6, z: c.z + v.z * 1.6, r: 14 }];
  if (player.on) at.push({ x: p.x, z: p.z, r: 26 }); if (Math.hypot(c.x, c.z) < 160 || Math.hypot(p.x, p.z) < 160) at.push({ x: 0, z: 5, r: 40 });
  updateFields(at); updateTrunks(at.slice(0, 2).map(p => ({ ...p, r: 12 })).concat(player.on ? [{ x: p.x, z: p.z, r: 7 }] : []));
}
/** The soft edge of the map: slows the car on its way out and rolls it back. True when it is outside. */
export function holdInside(car, dt) {
  const [x0, z0, x1, z1] = K.rect, t = car.b.translation(), dx = Math.max(x0 - t.x, 0) - Math.max(t.x - x1, 0), dz = Math.max(z0 - t.z, 0) - Math.max(t.z - z1, 0);
  if (!dx && !dz) return false;
  const l = car.b.linvel(), push = (v, d) => { if (!d) return v; const out = v * d < 0; return (out ? v * (1 - Math.min(1, dt * (0.6 + Math.abs(d) * 0.12))) : v) + d * dt * 0.35; };
  car.b.setLinvel({ x: push(l.x, dx), y: l.y, z: push(l.z, dz) }, true); return true;
}
