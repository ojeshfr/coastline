import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';

const ASSETS = Object.freeze({
  gt: 'gt-hd.glb',
  apex: 'sports-hd.glb',
  sedan: 'sedan-hd.glb',
  suv: 'suv-hd.glb',
});
const DIMENSIONS = {
  gt: [1.91, 1.27, 4.62],
  apex: [2, 1.15, 4.54],
  sedan: [1.83, 1.46, 4.64],
  suv: [1.94, 1.77, 4.58],
};
const loader = new GLTFLoader();
const models = new Map();
const cars = new WeakMap();
const xAxis = new THREE.Vector3(1, 0, 0);
const yAxis = new THREE.Vector3(0, 1, 0);
const yawQ = new THREE.Quaternion();
const rollQ = new THREE.Quaternion();
const tau = Math.PI * 2;

function source(id) {
  if (models.has(id)) return models.get(id);
  const url = new URL('./assets/cars/' + ASSETS[id], import.meta.url);
  const job = (async () => {
    const response = await fetch(url);
    if (!response.ok) throw new Error('Local model unavailable: ' + id);
    const gltf = await loader.parseAsync(await response.arrayBuffer(), '');
    const box = new THREE.Box3().setFromObject(gltf.scene, true);
    const size = box.getSize(new THREE.Vector3());
    if (![...size.toArray(), ...box.min.toArray()].every(Number.isFinite) ||
        Math.min(size.x, size.y, size.z) < 0.5) {
      throw new Error('Invalid bounds for ' + id);
    }
    let meshes = 0, triangles = 0, wheels = 0;
    gltf.scene.traverse(node => {
      if (node.isMesh) {
        meshes++;
        triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
      } else if (/^wheel-(front|rear)-(left|right)$/.test(node.name)) {
        wheels++;
      }
    });
    if (meshes > 32 || triangles > 20000 || wheels !== 4) {
      throw new Error('Model exceeds hero budget or is missing wheel pivots: ' + id);
    }
    return { scene: gltf.scene, box, size, triangles, meshes };
  })();
  models.set(id, job);
  // A failed local asset can be retried later; other vehicles are unaffected.
  job.catch(() => { if (models.get(id) === job) models.delete(id); });
  return job;
}

function stateFor(group) {
  let state = cars.get(group);
  if (!state) {
    state = {
      originals: group.children.map(node => [node, node.visible]),
      detail: null, wanted: false, id: null, request: 0, pending: null,
    };
    cars.set(group, state);
  }
  return state;
}

function switchVisual(state) {
  const on = !!(state.wanted && state.detail);
  if (state.detail) state.detail.root.visible = on;
  for (const [node, visible] of state.originals) node.visible = on ? false : visible;
  return on;
}

function detach(group, state) {
  if (!state.detail) return;
  group.remove(state.detail.root);
  // Geometries and unmodified materials belong to the shared source.
  for (const mat of state.detail.ownedMaterials) mat.dispose();
  state.detail = null;
  state.id = null;
}

function build(group, id, asset) {
  const root = new THREE.Group();
  root.name = 'coastline-detailed-' + id;
  const model = asset.scene.clone(true);
  root.add(model);
  const nominal = DIMENSIONS[id];
  const width = Number.isFinite(group.userData.width) ? group.userData.width : nominal[0];
  const height = Number.isFinite(group.userData.height) ? group.userData.height : nominal[1];
  const length = Number.isFinite(group.userData.length) ? group.userData.length : nominal[2];
  // Source conventions: metres, Y up, nose +Z. Game's forward axis is −Z.
  root.rotation.y = Math.PI;
  root.scale.set(width / asset.size.x, height / asset.size.y, length / asset.size.z);
  const center = asset.box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -asset.box.min.y, -center.z);

  const basePaint = group.children.find(node => node.name === 'paint')?.material?.color;
  const paint = new Map();
  const ownedMaterials = [];
  const wheels = [], tailLamps = [];
  model.traverse(node => {
    if (!node.isMesh) {
      if (/^wheel-(front|rear)-(left|right)$/.test(node.name) && node.children.length) {
        wheels.push({
          node, front: node.name.includes('front'), base: node.quaternion.clone(),
          radius: Math.max(0.2, (node.position.y - asset.box.min.y) * root.scale.y),
          angle: 0,
        });
      }
      return;
    }
    const mat = node.material;
    if (!mat || Array.isArray(mat)) return;
    // Only mutable paint and rear lights get per-instance materials.
    if (mat.name === 'paint' && basePaint) {
      if (!paint.has(mat)) {
        const painted = mat.clone();
        painted.color.copy(basePaint);
        paint.set(mat, painted);
        ownedMaterials.push(painted);
      }
      node.material = paint.get(mat);
    } else if (mat.name === 'accent' && node.position.z < -1) {
      const lamp = mat.clone();
      lamp.emissive.setRGB(0.65, 0.028, 0.004);
      lamp.emissiveIntensity = 0.5;
      node.material = lamp;
      tailLamps.push(lamp);
      ownedMaterials.push(lamp);
    }
    node.castShadow = mat.name === 'paint';
    node.receiveShadow = mat.name === 'paint' || mat.name === 'rubber';
  });
  root.visible = false;
  return {root, wheels, tailLamps, ownedMaterials, triangles: asset.triangles, meshes: asset.meshes};
}

/**
 * Request an optional hero-level vehicle model. A low-detail drive always keeps
 * the procedural geometry; a high-detail drive or garage may upgrade there.
 * Returns true only if the detailed mesh is mounted and currently visible.
 */
export async function requestDetailedCar(group, id, {quality = 'high', garage = false} = {}) {
  if (!group?.isGroup) return false;
  const state = stateFor(group);
  if (!ASSETS[id] || (!garage && ['low', 'compat', 'performance'].includes(quality))) {
    state.wanted = false;
    state.request++;
    state.pending = null;
    switchVisual(state);
    return false;
  }
  // Coalesce concurrent calls for the selected vehicle, including garage entry.
  state.wanted = true;
  if (state.id === id && state.detail) return switchVisual(state);
  if (state.pending?.id === id) return state.pending.promise;
  if (state.detail) detach(group, state);
  switchVisual(state);
  const requested = ++state.request;
  const parent = group.parent;
  const promise = (async () => {
    try {
      const asset = await source(id);
      // Vehicle may be removed or switched before its model finishes loading.
      if (requested !== state.request || !state.wanted ||
          (parent && group.parent !== parent) ||
          (group.userData.typeId && group.userData.typeId !== id)) return false;
      state.detail = build(group, id, asset);
      state.id = id;
      group.add(state.detail.root);
      return switchVisual(state);
    } catch {
      if (requested === state.request) {
        detach(group, state);
        state.wanted = false;
        switchVisual(state);
      }
      return false;
    } finally {
      if (state.pending?.promise === promise) state.pending = null;
    }
  })();
  state.pending = {id, promise};
  return promise;
}

export function setDetailedCarVisible(group, visible) {
  const state = cars.get(group);
  if (!state) return false;
  state.wanted = !!visible;
  if (!state.wanted) {
    state.request++;
    state.pending = null;
  }
  return switchVisual(state);
}

export function updateDetailedCar(group, {speed = 0, steer = 0, dt = 0, brake = false} = {}) {
  const state = cars.get(group);
  if (!state?.detail?.root.visible) return;
  const safeDt = Math.min(0.25, Math.max(0, Number.isFinite(dt) ? dt : 0));
  const safeSpeed = Number.isFinite(speed) ? speed : 0;
  const safeSteer = Math.max(-1, Math.min(1, Number.isFinite(steer) ? steer : 0));
  for (const w of state.detail.wheels) {
    // In +Z source coordinates the wheel roll sign is positive when moving forward.
    w.angle = (w.angle + safeSpeed * safeDt / w.radius) % tau;
    yawQ.setFromAxisAngle(yAxis, w.front ? -safeSteer * 0.36 : 0);
    rollQ.setFromAxisAngle(xAxis, w.angle);
    w.node.quaternion.copy(w.base).multiply(yawQ).multiply(rollQ);
  }
  for (const lamp of state.detail.tailLamps) lamp.emissiveIntensity = brake ? 2.4 : 0.5;
}

/** Release per-instance paint/light materials on garage car replacement.
 * The cached shared source geometry remains available to future selections.
 */
export function disposeDetailedCar(group){
 const state=cars.get(group);
 if(!state)return;
 state.wanted=false;state.request++;state.pending=null;
 detach(group,state);switchVisual(state);cars.delete(group);
}
