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
// Radians per m/s², maximum radians, and exponential settling rate (1/s).
// Stiffer sports suspension responds less than the sedan or taller SUV.
const SUSPENSION = {
  gt:    {pitchGain: .0029, rollGain: .0045, pitchMax: .030, rollMax: .038, rate: 8.0},
  apex:  {pitchGain: .0019, rollGain: .0030, pitchMax: .022, rollMax: .030, rate: 9.0},
  sedan: {pitchGain: .0034, rollGain: .0055, pitchMax: .035, rollMax: .045, rate: 7.5},
  suv:   {pitchGain: .0045, rollGain: .0068, pitchMax: .040, rollMax: .050, rate: 6.5},
};
const signedLimit = (n, max) => Math.max(-max, Math.min(max, n));

function createBodyRig(wheels, asset, id) {
  if (wheels.length !== 4) return null;
  const host = wheels[0].node.parent;
  if (!host || wheels.some(w => w.node.parent !== host)) return null;
  const wheelNodes = new Set(wheels.map(w => w.node));
  const panels = host.children.filter(node => !wheelNodes.has(node));
  if (!panels.length || panels.some(n => !n.isMesh)) return null;
  const group = new THREE.Group();
  group.name = 'coastline-body-suspension';
  // Approximate centre of mass above the axle. Wheels remain direct children
  // of host, so body movement cannot change wheel positions, steering or grip.
  const axleY = wheels.reduce((sum, w) => sum + w.node.position.y, 0) / 4;
  group.position.set(0, axleY + .13 * asset.size.y, 0);
  host.add(group);
  for (const panel of panels) {
    panel.position.sub(group.position);
    group.add(panel);
  }
  return {group, pitch: 0, roll: 0, profile: SUSPENSION[id] || SUSPENSION.gt};
}

function neutralBody(body) {
  if (!body) return;
  body.pitch = 0;
  body.roll = 0;
  body.group.rotation.set(0, 0, 0);
}

function animateBody(body, acceleration, lateralAcceleration, dt, active) {
  if (!body) return;
  if (!active) {
    neutralBody(body);
    return;
  }
  const cfg = body.profile;
  const a = Number.isFinite(acceleration) ? acceleration : 0;
  const lateral = Number.isFinite(lateralAcceleration) ? lateralAcceleration : 0;
  // Asset nose +Z: positive forward acceleration lifts its nose. A turn
  // toward game +X compresses the outside (asset +X) side of the body.
  const targetPitch = signedLimit(-a * cfg.pitchGain, cfg.pitchMax);
  const targetRoll = signedLimit(-lateral * cfg.rollGain, cfg.rollMax);
  const k = 1 - Math.exp(-cfg.rate * dt);
  body.pitch += (targetPitch - body.pitch) * k;
  body.roll += (targetRoll - body.roll) * k;
  body.group.rotation.set(body.pitch, 0, body.roll);
}

// The licensed meshes have only position/normal data, not authored UVs. Append
// small original registration details to their existing trim batches instead
// of adding a decal texture, transparent pass or extra draw calls.
function appendGeometry(mesh, extras) {
  const base = mesh.geometry;
  const pos = [], normal = [];
  const inv = mesh.matrixWorld.clone().invert();
  const append = g => {
    const p = g.attributes.position, n = g.attributes.normal;
    for (let j = 0, end = g.index?.count ?? p.count; j < end; j++) {
      const i = g.index ? g.index.getX(j) : j;
      pos.push(p.getX(i), p.getY(i), p.getZ(i));
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
    }
  };
  append(base);
  for (const g of extras) {
    g.applyMatrix4(inv);
    append(g);
    g.dispose();
  }
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  merged.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  merged.computeBoundingBox();
  merged.computeBoundingSphere();
  mesh.geometry = merged;
}

function addRegistration(scene, box, id) {
  scene.updateMatrixWorld(true);
  let metal, rubber, tail;
  scene.traverse(n => {
    if (!n.isMesh || /wheel-/.test(n.parent?.name || '')) return;
    const m = n.material?.name;
    if (m === 'metal' && !metal) metal = n;
    if (m === 'rubber' && !rubber) rubber = n;
    if (m === 'accent' && n.position.z < -1) tail = n;
  });
  if (!metal || !rubber || !tail) return;
  // Rear of the source is −Z. Stay within the verified full vehicle bounds.
  const bodyY = tail.getWorldPosition(new THREE.Vector3()).y;
  const plateY = bodyY - (id === 'suv' ? 0.23 : 0.17);
  const z = box.min.z + 0.035;
  const plate = new THREE.BoxGeometry(0.43, 0.125, 0.013).translate(0, plateY, z);
  appendGeometry(metal, [plate]);

  const glyphs = {
    C: [[0,0,2,0],[0,0,0,4],[0,4,2,4]],
    L: [[0,0,0,4],[0,4,2,4]],
    '-': [[0,2,2,2]],
    0: [[0,0,2,0],[2,0,2,4],[2,4,0,4],[0,4,0,0]],
    1: [[1,0,1,4],[0.45,0.65,1,0],[0,4,2,4]],
  };
  const strokes = [];
  const word = 'CL-01', unit = 0.013;
  for (let c = 0; c < word.length; c++) {
    for (const [ax, ay, bx, by] of glyphs[word[c]]) {
      // Rearward observer sees local +X on screen left, so mirror the placement.
      const x1 = -(c * 4 + ax - 9) * unit;
      const x2 = -(c * 4 + bx - 9) * unit;
      const y1 = plateY + (2 - ay) * unit;
      const y2 = plateY + (2 - by) * unit;
      const dx = x2 - x1, dy = y2 - y1;
      const bar = new THREE.PlaneGeometry(Math.hypot(dx,dy) + 0.006, 0.006);
      bar.rotateY(Math.PI);
      bar.rotateZ(Math.atan2(dy, dx));
      bar.translate((x1 + x2)/2, (y1 + y2)/2, z - 0.008);
      strokes.push(bar);
    }
  }
  appendGeometry(rubber, strokes);
}

function physicalPaint(mat, tint) {
  const material = new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: tint || mat.color,
    metalness: 0.39,
    roughness: 0.255,
    clearcoat: 1,
    clearcoatRoughness: 0.105,
    ior: 1.49,
    specularIntensity: 0.95,
    specularColor: new THREE.Color('#fffaf5'),
    vertexColors: mat.vertexColors,
    side: mat.side,
    flatShading: mat.flatShading,
  });
  return material;
}

function physicalGlass(mat) {
  // Opaque tinted glass stands in for the closed cabin; no transmission pass.
  return new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color,
    roughness: 0.115,
    metalness: 0.02,
    clearcoat: 0.58,
    clearcoatRoughness: 0.08,
    ior: 1.52,
    specularIntensity: 1,
    side: mat.side,
  });
}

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
    addRegistration(gltf.scene, box, id);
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
  if (state.detail) {
    state.detail.root.visible = on;
    if (!on) neutralBody(state.detail.body);
  }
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
  const variants = new Map();
  const ownedMaterials = [];
  const wheels = [], tailLamps = [];
  function variant(mat, role, create) {
    const key = mat.uuid + ':' + role;
    if (!variants.has(key)) {
      const next = create();
      variants.set(key, next);
      ownedMaterials.push(next);
    }
    return variants.get(key);
  }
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
    const wheelPart = /wheel-/.test(node.parent?.name || '');
    if (mat.name === 'paint') {
      node.material = variant(mat, 'clearcoat', () => physicalPaint(mat, basePaint));
    } else if (mat.name === 'glass') {
      node.material = variant(mat, 'glass', () => physicalGlass(mat));
    } else if (mat.name === 'accent' && node.position.z < -1 && !wheelPart) {
      const lamp = variant(mat, 'tail', () => {
        const copy = mat.clone();
        copy.color.set('#8a1d12');
        copy.emissive.setRGB(0.65, 0.028, 0.004);
        copy.emissiveIntensity = 0.5;
        copy.roughness = 0.26;
        return copy;
      });
      node.material = lamp;
      tailLamps.push(lamp);
    } else if (mat.name === 'metal') {
      // Distinguish clean machined alloy wheels from satin body trim.
      node.material = variant(mat, wheelPart ? 'alloy' : 'trim', () => {
        const copy = mat.clone();
        copy.roughness = wheelPart ? 0.23 : 0.39;
        copy.metalness = wheelPart ? 0.85 : 0.64;
        return copy;
      });
    } else if (mat.name === 'rubber') {
      node.material = variant(mat, wheelPart ? 'tyre' : 'moulding', () => {
        const copy = mat.clone();
        copy.roughness = wheelPart ? 0.94 : 0.65;
        copy.metalness = 0;
        return copy;
      });
    } else if (mat.name === 'light') {
      node.material = variant(mat, 'headlight', () => {
        const copy = mat.clone();
        copy.roughness = 0.16;
        copy.emissiveIntensity = 1.25;
        return copy;
      });
    }
    node.castShadow = mat.name === 'paint';
    node.receiveShadow = mat.name === 'paint' || mat.name === 'rubber';
  });
  const body = createBodyRig(wheels, asset, id);
  root.visible = false;
  return {root, body, wheels, tailLamps, ownedMaterials, triangles: asset.triangles, meshes: asset.meshes};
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

export function updateDetailedCar(group, {
  speed = 0, steer = 0, dt = 0, brake = false,
  acceleration = 0, lateralAcceleration = 0, suspensionActive = false,
} = {}) {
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
  animateBody(state.detail.body, acceleration, lateralAcceleration, safeDt, !!suspensionActive);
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
