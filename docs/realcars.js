import {fitVela,fitAfterfire} from './vela-detail.js';
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import {
  canUsePorschePreview,
  loadPorschePreviewAsset,
  resetPorschePreviewCache,
  buildPorschePreviewInstance,
  updatePorschePreviewInstance,
  updatePorschePreviewInstruments,
  getPorschePreviewPaintedReadout,
  disposePorschePreviewInstance,
  porschePreviewMeta,
  PORSCHE_PREVIEW_ASSET,
} from './porsche-preview.js';
import {PORSCHE_COMPACT_ASSET,loadPorscheCompactAsset,resetPorscheCompactCache,buildPorscheCompactInstance,updatePorscheCompactInstance} from './porsche-compact.js';

const ASSETS = Object.freeze({
  gt: 'gt-hd.glb',
  apex: 'sports-hd.glb',
  sedan: 'sedan-hd.glb',
  suv: 'suv-hd.glb',
});
// Only these exact reviewed derivatives may exceed the legacy 20k limit.
// Adding another car requires its own verified bytes, license, scene and tests;
// do not raise the generic topology budget. Original same-type HD files
// remain the legacy fallbacks.
const ALTA_COMPACT_V8 = Object.freeze({
    key: 'suv-alta-original', file: 'alta-original-v7-compact.glb',
    bytes: 416952,
    hash: '8c63368dd50c25e533383af05246ddef4b5a15b5e6a48c697d95203c79180305',
    triangles: 19832, meshes: 19, images: 0, materialCount: 8,
    // Original car geometry: physical lower body width (below side mirrors).
    bodyWidth: 1.9441849,
    bounds: Object.freeze([2.1380000114,1.7273228168,4.7197036743]),
    requiredMaterials: Object.freeze(['paint','glass','rubber','metal','light','accent','brake','plate']),
    frontName: 'Alta_light', rearName: 'Alta_accent',
    fixedBodyMeshes: Object.freeze([]),
    wheelMaterials: Object.freeze(['brake','metal','rubber']),
    pivotHost: 'Alta_Original_V7',
    wheelPivots: Object.freeze({
      'wheel-front-left': Object.freeze([-.795,.355,1.36]),
      'wheel-front-right': Object.freeze([.795,.355,1.36]),
      'wheel-rear-left': Object.freeze([-.795,.355,-1.41]),
      'wheel-rear-right': Object.freeze([.795,.355,-1.41]),
    }),
    extensions: Object.freeze(['KHR_materials_clearcoat']),
});
const APPROVED_EXTERIORS = Object.freeze({
  gt: Object.freeze({
    key: 'gt-concept', file: 'car-concept-exterior.glb',
    bytes: 1401332,
    hash: '74051b0cc5d9c41e9124d5487adab61f12143afb54735c937556603dee6d7b48',
    triangles: 43750, meshes: 25, images: 1, materialCount: 10,
    // Measured original exterior at 4.62m length, neutral wheels, excluding
    // the six side-mirror pieces; mirrors may overhang the physical body.
    bodyWidth: 2.389108654,
    bounds: Object.freeze([2.478813,1.218139,4.62]),
    requiredMaterials: Object.freeze(['paint','glass','metal','rubber','light','accent','dark-trim','indicator','caliper','tread']),
    frontName: 'body_light', rearName: 'body_accent',
    fixedBodyMeshes: Object.freeze(['body_caliper']),
    wheelMaterials: Object.freeze(['metal', 'rubber', 'tread']),
    textureName: 'tread-normal-unbranded', textureSize: Object.freeze([512,128]),
    extensions: Object.freeze(['KHR_materials_clearcoat', 'KHR_materials_emissive_strength']),
  }),
  apex: Object.freeze({
    key: 'apex-vela-v10', file: 'vela-original-v10.glb',
    bytes: 765736,
    hash: '228475ccb860a207c4e704f9fae45fdb9bca9fa746b0eb2ef4c4ce441e038a3a',
    triangles: 35494, meshes: 20, images: 0, materialCount: 9,
    // Mirror spans are visual only; fit the measured physical body width.
    bodyWidth: 2.082061290740967,
    bounds: Object.freeze([2.180000066757202,1.1600805521011353,4.588073968887329]),
    requiredMaterials: Object.freeze(['accent','glass','light','metal','paint','plate','rubber','vent','brake']),
    frontName: 'Vela_light', rearName: 'Vela_accent',
    fixedBodyMeshes: Object.freeze([]),
    wheelMaterials: Object.freeze(['brake','metal','rubber']),
    pivotHost: 'Vela_Original_V10',
    wheelPivots: Object.freeze({
      'wheel-front-left': Object.freeze([-.833,.345,1.34]),
      'wheel-front-right': Object.freeze([.833,.345,1.34]),
      'wheel-rear-left': Object.freeze([-.848,.345,-1.34]),
      'wheel-rear-right': Object.freeze([.848,.345,-1.34]),
    }),
    staticNodes: Object.freeze({
      Vela_accent:'accent', Vela_glass:'glass', Vela_light:'light',
      Vela_metal:'metal', Vela_paint:'paint', Vela_plate:'plate',
      Vela_rubber:'rubber', Vela_vent:'vent',
    }),
    extensions: Object.freeze(['KHR_materials_clearcoat']),
  }),
  sedan: Object.freeze({
    key: 'sedan-linea-v11', file: 'linea-sport-sedan-v11.glb',
    bytes: 1375412,
    hash: '1958c570c69a35207256d563291da499eb5107a8b680d0932117dc78e45bc061',
    triangles: 44006, meshes: 24, images: 0, materialCount: 13,
    // Width at the doors, below the mirror overhang. Gameplay dimensions do not change.
    bodyWidth: 1.9213945865631104,
    bounds: Object.freeze([2.103759527206421,1.4529937505722046,4.811553955078125]),
    requiredMaterials: Object.freeze(['accent','brake','caliper','dark-red','dark-trim','glass','indicator','light','metal','paint','plate','rim','rubber']),
    frontName: 'Linea_light', rearName: 'Linea_accent',
    // Wheel discs rotate with the rim; retain the separate stationary brake hardware at axle height.
    fixedBodyMeshes: Object.freeze(['Linea_caliper','Linea_brake']),
    wheelMaterials: Object.freeze(['brake','rim','rubber']),
    pivotHost: 'Linea_Vinish_V11',
    wheelPivots: Object.freeze({
      'wheel-front-left': Object.freeze([-.8,.345,1.43]),
      'wheel-front-right': Object.freeze([.8,.345,1.43]),
      'wheel-rear-left': Object.freeze([-.8,.345,-1.43]),
      'wheel-rear-right': Object.freeze([.8,.345,-1.43]),
    }),
    staticNodes: Object.freeze({
      Linea_accent:'accent', Linea_brake:'brake', Linea_caliper:'caliper',
      Linea_dark_red:'dark-red', Linea_dark_trim:'dark-trim', Linea_glass:'glass',
      Linea_indicator:'indicator', Linea_light:'light', Linea_metal:'metal',
      Linea_paint:'paint', Linea_plate:'plate', Linea_rubber:'rubber',
    }),
    extensions: Object.freeze(['KHR_materials_clearcoat']),
  }),
  suv: Object.freeze({
    ...ALTA_COMPACT_V8,
    key: 'suv-alta-v9', file: 'alta-original-v9.glb',
    bytes: 478404,
    hash: 'ada7d50f8c8bd24ca48abd41f2da2ef5b0971cc666aa5bfcb9cd4a0bfeae8327',
    triangles: 21565,
    // Preserve the exact reviewed V8 compact as first High/garage fallback.
    // Its separate SHA and primitive/material/bounds checks still apply.
    fallback: ALTA_COMPACT_V8,
  }),
});
const APPROVED_BUDGET = Object.freeze({maxBytes: 1800000, maxTriangles: 45000, maxMeshes: 25});
const failedAdvanced = new Set();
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
  const siblings = host.children.filter(node => !wheelNodes.has(node));
  if (!siblings.length || siblings.some(n => !n.isMesh)) return null;
  // This derivative merges the four stationary brake calipers into one mesh;
  // keep their axle-relative position when the suspended body moves.
  const panels = siblings.filter(n => !asset.approved?.fixedBodyMeshes.includes(n.name));
  if (!panels.length) return null;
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

function animateBody(body, acceleration, lateralAcceleration, dt, active, attitude) {
  if (!body) return;
  if (!active) {
    neutralBody(body);
    return;
  }
  const cfg = body.profile;
  // A fixed-simulation-step attitude may be supplied by the current handling
  // model. Do not integrate this again at the renderer's variable cadence.
  // No optional attitude: exact legacy/Low adapter behavior.
  if (attitude && Number.isFinite(attitude.pitch) && Number.isFinite(attitude.roll)) {
    body.pitch = signedLimit(attitude.pitch, cfg.pitchMax);
    body.roll = signedLimit(attitude.roll, cfg.rollMax);
    body.group.rotation.set(body.pitch, 0, body.roll);
    return;
  }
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
    metalness: 0.55,
    roughness: 0.206,
    clearcoat: 1,
    clearcoatRoughness: 0.061,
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
    clearcoat: 0.88,
    clearcoatRoughness: 0.08,
    ior: 1.52,
    specularIntensity: 1,
    side: mat.side,
  });
}

// Check all embedded resources before calling the loader; prevent an altered
// model from fetching an external image/buffer or allocating arbitrary data.
function embeddedGlb(buffer, limit) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 28 || buffer.byteLength > limit) {
    throw new Error('Vehicle GLB size invalid');
  }
  const v = new DataView(buffer);
  if (v.getUint32(0,true) !== 0x46546c67 || v.getUint32(4,true) !== 2 ||
      v.getUint32(8,true) !== buffer.byteLength || v.getUint32(16,true) !== 0x4e4f534a) {
    throw new Error('Vehicle GLB header invalid');
  }
  const n = v.getUint32(12,true), bin = 20 + n;
  if (!n || n % 4 || bin + 8 > buffer.byteLength ||
      v.getUint32(bin + 4,true) !== 0x004e4942 ||
      bin + 8 + v.getUint32(bin,true) !== buffer.byteLength) {
    throw new Error('Vehicle GLB chunk invalid');
  }
  const doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer,20,n)));
  if (!Array.isArray(doc.buffers) || doc.buffers.length !== 1 ||
      !Number.isInteger(doc.buffers[0].byteLength) || doc.buffers[0].byteLength < 1 ||
      doc.buffers[0].byteLength > v.getUint32(bin,true) ||
      v.getUint32(bin,true)-doc.buffers[0].byteLength > 3) {
    throw new Error('Vehicle GLB embedded buffer invalid');
  }
  for (const item of [...doc.buffers,...(doc.images || [])]) {
    if (item.uri != null) throw new Error('External vehicle GLB resource rejected');
  }
  return doc;
}
function approvedExterior(id,key=null) {
  const main=APPROVED_EXTERIORS[id];
  if(key===null || key===main?.key)return main||null;
  if(key===main?.fallback?.key)return main.fallback;
  return null;
}
export function validateHeroExteriorGlb(buffer, id = 'gt', key = null) {
  const approved = approvedExterior(id,key);
  if (!approved) throw new Error('Unapproved hero exterior');
  const doc = embeddedGlb(buffer, APPROVED_BUDGET.maxBytes);
  if (buffer.byteLength !== approved.bytes || doc.materials?.length !== approved.materialCount ||
      (doc.images || []).length !== approved.images ||
      (doc.textures || []).length !== approved.images ||
      (doc.extensionsUsed || []).slice().sort().join(',') !== approved.extensions.slice().sort().join(',') ||
      (doc.extensionsRequired || []).some(e => !approved.extensions.includes(e))) {
    throw new Error('Hero exterior manifest mismatch');
  }
  if (approved.images === 1) {
    const im = doc.images[0];
    if (im.name !== approved.textureName || im.mimeType !== 'image/png' ||
        !Number.isInteger(im.bufferView) || !doc.bufferViews?.[im.bufferView]) {
      throw new Error('Hero texture unexpected');
    }
  }
  let triangles = 0, meshes = 0;
  for (const mesh of doc.meshes || []) for (const prim of mesh.primitives || []) {
    const accessor = doc.accessors?.[prim.indices ?? prim.attributes?.POSITION];
    if ((prim.mode ?? 4) !== 4 || !Number.isInteger(accessor?.count) || accessor.count % 3 ||
        accessor.count < 3 || prim.extensions) throw new Error('Hero primitive invalid');
    meshes++; triangles += accessor.count / 3;
  }
  const wheelNames = (doc.nodes || []).filter(n => /^wheel-(front|rear)-(left|right)$/.test(n.name));
  if (triangles !== approved.triangles || triangles > APPROVED_BUDGET.maxTriangles ||
      meshes !== approved.meshes || meshes > APPROVED_BUDGET.maxMeshes ||
      wheelNames.length !== 4 || new Set(wheelNames.map(n=>n.name)).size !== 4) {
    throw new Error('Hero topology manifest mismatch');
  }
  return doc;
}
async function verifyHeroHash(buffer, approved) {
  // Web Crypto is available on production HTTPS and trusted localhost. If it
  // is absent or the bytes differ, use the original HD instead of weakening
  // the exceptional geometry allowance granted to this audited derivative.
  const bytes = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256',buffer));
  const hash = Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  if (hash !== approved.hash) throw new Error('Hero exterior SHA-256 mismatch');
}
function disposeRejectedScene(scene) {
  const geos = new Set(), mats = new Set(), maps = new Set(), images = new Set();
  scene?.traverse(n => {
    if (!n.isMesh) return;
    geos.add(n.geometry);
    for (const m of Array.isArray(n.material)?n.material:[n.material]) {
      if (!m) continue;
      mats.add(m);
      for (const v of Object.values(m)) if (v?.isTexture) {
        maps.add(v); if(v.image?.close) images.add(v.image);
      }
    }
  });
  for (const g of geos) g?.dispose();
  for (const t of maps) t.dispose();
  for (const m of mats) m.dispose();
  for (const im of images) im.close();
}
function validateLoadedHero(scene, approved, wheels, size) {
  const nodes = new Set(wheels.map(w => w.name));
  const host = wheels[0]?.parent;
  if (wheels.length !== 4 || nodes.size !== 4 || !host ||
      wheels.some(w => w.parent !== host ||
        w.children.length !== approved.wheelMaterials.length ||
        w.children.some(n=>!n.isMesh) ||
        approved.wheelMaterials.some(role=>!w.children.some(n=>n.material?.name===role)) ||
        !w.position.toArray().every(Number.isFinite) ||
        (approved.wheelPivots && w.position.toArray().some((n,i)=>Math.abs(n-approved.wheelPivots[w.name]?.[i])>.001)))) {
    throw new Error('Hero wheel hierarchy invalid');
  }
  if ((approved.pivotHost && host.name!==approved.pivotHost) ||
      host.children.some(n=>!wheels.includes(n) && !n.isMesh) ||
      size.toArray().some((n,i)=>Math.abs(n-approved.bounds[i])>.08)) {
    throw new Error('Hero body hierarchy/bounds invalid');
  }
  if (approved.staticNodes) {
    const body = host.children.filter(n=>!wheels.includes(n));
    const names = new Set(body.map(n=>n.name));
    const expected = Object.entries(approved.staticNodes);
    if (body.length !== expected.length || names.size !== expected.length ||
        expected.some(([name,role])=>!body.some(n=>n.name===name && n.material?.name===role))) {
      throw new Error('Hero body material map invalid');
    }
  }
  const roles = new Set();
  const normals = new Set();
  let front = false, rear = false;
  scene.traverse(n=>{
    if(!n.isMesh) return;
    const mat=n.material;
    roles.add(mat?.name);
    if (mat?.normalMap) normals.add(mat.normalMap);
    if (mat?.name==='light' && n.name===approved.frontName) front=true;
    if (mat?.name==='accent' && n.name===approved.rearName && n.position.z < -1) rear=true;
  });
  if (approved.requiredMaterials.some(n=>!roles.has(n)) ||
      !front || !rear || normals.size!==approved.images) {
    throw new Error('Hero material/lamp map invalid');
  }
  if (approved.images===1) {
    const map = [...normals][0], image = map.image;
    if (image?.width!==approved.textureSize[0] || image?.height!==approved.textureSize[1] ||
        map.colorSpace !== THREE.NoColorSpace) throw new Error('Hero tread normal invalid');
  }
}
async function boundedAssetBytes(response,limit) {
  const length=Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(length) && length>limit) throw new Error('Local model exceeds byte budget');
  if (!response.body?.getReader) {
    const bytes=await response.arrayBuffer();
    if (bytes.byteLength>limit) throw new Error('Local model exceeds byte budget');
    return bytes;
  }
  const reader=response.body.getReader(),chunks=[];
  let total=0;
  try {
    while (true) {
      const {value,done}=await reader.read();
      if(done)break;
      total+=value.byteLength;
      if(total>limit) {
        await reader.cancel();
        throw new Error('Local model exceeds byte budget');
      }
      chunks.push(value);
    }
    const output=new Uint8Array(total);let offset=0;
    for(const chunk of chunks){output.set(chunk,offset);offset+=chunk.byteLength;}
    return output.buffer;
  } finally {
    reader.releaseLock();
  }
}
function source(id, approved = null) {
  // Descriptor identity must match the immutable approved manifest. No
  // caller-supplied path, arbitrary higher limit or alternate URL.
  if (approved && approvedExterior(id,approved.key)!==approved) {
    return Promise.reject(new Error('Unapproved hero exterior'));
  }
  const key = approved?.key || id;
  if (models.has(key)) return models.get(key);
  const url = new URL('./assets/cars/' + (approved?.file || ASSETS[id]), import.meta.url);
  const job = (async () => {
    const limit = approved ? APPROVED_BUDGET.maxBytes : 600000;
    const response = await fetch(url, {mode:'same-origin',credentials:'same-origin',redirect:'error'});
    if (!response.ok) throw new Error('Local model unavailable: ' + key);
    const bytes = await boundedAssetBytes(response,limit);
    if (approved) {
      validateHeroExteriorGlb(bytes,id,approved.key);
      await verifyHeroHash(bytes,approved);
    } else embeddedGlb(bytes,limit);
    const gltf = await loader.parseAsync(bytes, '');
    try {
      const box = new THREE.Box3().setFromObject(gltf.scene, true);
      const size = box.getSize(new THREE.Vector3());
      if (![...size.toArray(), ...box.min.toArray()].every(Number.isFinite) ||
          Math.min(size.x, size.y, size.z) < 0.5) {
        throw new Error('Invalid bounds for ' + id);
      }
      // The derivative has no original license plate or logo. Do not append
      // legacy registration geometry (would strip its vertex colors/UVs).
      if (!approved) addRegistration(gltf.scene, box, id);
      let meshes = 0, triangles = 0;
      const wheels=[];
      gltf.scene.traverse(node => {
        if (node.isMesh) {
          meshes++;
          triangles += (node.geometry.index?.count ?? node.geometry.attributes.position.count) / 3;
        } else if (/^wheel-(front|rear)-(left|right)$/.test(node.name)) {
          wheels.push(node);
        }
      });
      if (approved) {
        if (triangles!==approved.triangles || meshes!==approved.meshes) throw new Error('Loaded hero topology mismatch');
        validateLoadedHero(gltf.scene,approved,wheels,size);
      } else if (meshes > 32 || triangles > 20000 || wheels.length !== 4) {
        throw new Error('Model exceeds legacy hero budget or is missing wheel pivots: ' + id);
      }
      return {scene:gltf.scene,box,size,triangles,meshes,approved,
        variant:approved ? 'hero' : 'legacy', assetKey:key};
    } catch(error) {
      disposeRejectedScene(gltf.scene);
      throw error;
    }
  })();
  models.set(key, job);
  // A single advanced-file rejection per page avoids repeated failing
  // requests. Explicit retryHero allows a new attempt. Legacy retry semantics
  // remain unchanged; fixed cache keys bound total shared geometry.
  job.catch(() => {
    if (models.get(key)!==job) return;
    if (approved) failedAdvanced.add(key);
    else models.delete(key);
  });
  return job;
}

function stateFor(group) {
  let state = cars.get(group);
  if (!state) {
    state = {
      originals: group.children.map(node => [node, node.visible]),
      detail: null, wanted: false, id: null, request: 0, pending: null,
      target: null, heroError: null,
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
  state.detail.fire?.dispose();
  state.detail.trimKit?.dispose();
  // Geometries and unmodified materials belong to the shared source.
  if (state.detail.variant === 'porsche-preview') disposePorschePreviewInstance(state.detail);
  else for (const mat of state.detail.ownedMaterials) mat.dispose();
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
  // Collision width remains the original procedural physical body width,
  // not mirror width. Source measurement excludes mirror pieces; their small
  // overhang is retained visually, never used to alter collision dimensions.
  root.scale.set(width / (asset.approved?.bodyWidth || asset.size.x), height / asset.size.y, length / asset.size.z);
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
  if (asset.approved && (!body || wheels.length!==4 || !tailLamps.length)) {
    for (const mat of ownedMaterials) mat.dispose();
    throw new Error('Hero instance rig invalid');
  }
  root.userData.detailVariant = asset.variant;
  root.userData.detailAssetKey = asset.assetKey;
  root.visible = false;
  const trimKit=asset.approved?.key==='apex-vela-v10'?fitVela(body,wheels):null;
  return {root, body, trimKit, wheels, tailLamps, ownedMaterials, triangles: asset.triangles, meshes: asset.meshes, variant:asset.variant, assetKey:asset.assetKey};
}

/**
 * Legacy HD is enabled by the established quality/garage gate. Advanced
 * hero gating additionally uses the *actual* renderer quality (heroQuality),
 * because Auto in main.js can allow legacy HD at adaptive Low.
 * Only a real four-anchor player car may mount either detailed variant.
 * Low/performance outside garage starts no request. On downgrade detach
 * advanced instance materials; the fixed, single source cache is reusable.
 */
export async function requestDetailedCar(group, id, {
  quality = 'high', heroQuality = quality, garage = false, retryHero = false,
  porschePreview = false, mobile = false,
} = {}) {
  if (!group?.isGroup || group.userData?.typeId !== id ||
      group.userData?.wheels?.length !== 4) return false; // no traffic upgrades
  const state = stateFor(group);
  const isPorsche=id==='porsche';
  if ((!ASSETS[id]&&!isPorsche) || (!isPorsche&&!garage && ['low', 'compat', 'performance'].includes(quality))) {
    state.wanted = false;
    state.request++;
    state.pending = null;
    state.target = null;
    if (state.detail?.variant==='hero'||state.detail?.variant==='porsche-preview'||state.detail?.variant==='porsche-compact') detach(group,state);
    switchVisual(state);
    return false;
  }
  const porscheAllowed = canUsePorschePreview({
    optIn: porschePreview, id, quality, heroQuality, garage, mobile, fallback: false,
  });
  const approved = APPROVED_EXTERIORS[id];
  const advanced = !!(approved && (garage || (quality==='high' && heroQuality==='high')));
  const target = porscheAllowed ? 'porsche-preview' : isPorsche?'porsche-compact':(advanced ? 'hero' : 'legacy');
  const chain = advanced ? [approved,approved.fallback].filter(Boolean) : [];
  const failed = retryHero ? chain.filter(a=>failedAdvanced.has(a.key)) : [];
  const retry = failed.length>0 || (retryHero && (porscheAllowed||isPorsche));
  for (const a of failed) {models.delete(a.key);failedAdvanced.delete(a.key);}
  if (retryHero && porscheAllowed) resetPorschePreviewCache();
  if (retryHero && isPorsche) resetPorscheCompactCache();
  state.wanted = true;
  if (state.pending?.id === id && state.pending?.target===target && !retry) {
    return state.pending.promise;
  }
  if (state.detail && state.id===id && state.target===target && !retry) {
    return switchVisual(state);
  }
  if (state.detail && (state.id!==id || (state.detail.variant==='hero' && !advanced) || (state.detail.variant==='porsche-preview' && !porscheAllowed) || (state.detail.variant==='porsche-compact'&&!isPorsche))) {
    detach(group,state);
  }
  // Keep an already loaded legacy detail visible during a hero upgrade.
  // An advanced body is never rendered while a legacy-only request proceeds.
  state.target=target;
  state.heroError=null;
  switchVisual(state);
  const requested = ++state.request;
  const parent = group.parent;
  const current = () => requested===state.request && state.wanted &&
    (!parent || group.parent===parent) && group.userData.typeId===id;
  const mount = async (descriptor) => {
    const asset = await source(id,descriptor);
    if (!current()) return false;
    // Two approved variants share the 'hero' classification but have
    // distinct source keys. A successful preferred retry must replace V8.
    if (state.id===id && state.detail?.assetKey===asset.assetKey) return switchVisual(state);
    const next = build(group,id,asset);
    detach(group,state);state.detail=next;state.id=id;
    group.add(next.root);
    return switchVisual(state);
  };
  const promise = (async () => {
    try {
      const errors=[];
      if (porscheAllowed) {
        if (!current()) return false;
        try {
          const asset = await loadPorschePreviewAsset({retry:retryHero});
          if (!current()) return false;
          if (state.id===id && state.detail?.assetKey===asset.assetKey) return switchVisual(state);
          const next = buildPorschePreviewInstance(group,asset);
          const exhaust=next.root.getObjectByName('body_exhaust');
          if(exhaust)next.fire=fitAfterfire(exhaust,true);
          detach(group,state);state.detail=next;state.id=id;
          group.add(next.root);
          return switchVisual(state);
        } catch (error) {
          if (!current()) return false;
          errors.push(PORSCHE_PREVIEW_ASSET.key+': '+String(error?.message||error));
          state.heroError=errors.join('; ');
        }
      }
      if(isPorsche){
        if (!current()) return false;
        try{const asset=await loadPorscheCompactAsset({retry:retryHero});if(!current())return false;
          if(state.id===id&&state.detail?.assetKey===asset.assetKey)return switchVisual(state);
          const next=buildPorscheCompactInstance(asset);
          const exhaust=next.root.getObjectByName('body_metal');
          if(exhaust)next.fire=fitAfterfire(exhaust,true);
          detach(group,state);state.detail=next;state.id=id;group.add(next.root);return switchVisual(state);
        }catch(error){if(!current())return false;errors.push(PORSCHE_COMPACT_ASSET.key+': '+String(error?.message||error));state.heroError=errors.join('; ');
          detach(group,state);state.wanted=false;state.target=null;switchVisual(state);return false;}
      }
      for (const descriptor of chain) {
        if (!current()) return false;
        try { return await mount(descriptor); }
        catch (error) {
          if (!current()) return false;
          errors.push(descriptor.key+': '+String(error?.message||error));
          state.heroError=errors.join('; ');
        }
      }
      // Exact per-car prior approved variant (Alta V8 only), then unchanged
      // same-type legacy HD, then procedural. Stale calls never seek fallback.
      if (!current()) return false;
      return await mount(null);
    } catch {
      if (current()) {
        detach(group,state);state.wanted=false;state.target=null;
        switchVisual(state);
      }
      return false;
    } finally {
      if (state.pending?.promise===promise) state.pending=null;
    }
  })();
  state.pending={id,target,promise};
  return promise;
}

export function setDetailedCarVisible(group, visible) {
  const state = cars.get(group);
  if (!state) return false;
  state.wanted = !!visible;
  if (!state.wanted) {
    state.request++;
    state.pending = null;
    state.target = null;
    if (state.detail?.variant==='hero'||state.detail?.variant==='porsche-preview'||state.detail?.variant==='porsche-compact') detach(group,state);
  }
  return switchVisual(state);
}

export function detailedCarStatus(group) {
  const state=cars.get(group),detail=state?.detail;
  const visible=!!detail?.root.visible;
  const status={active:visible?detail.variant:'procedural',
    target:state?.target||null,pending:!!state?.pending,
    assetKey:visible?detail.assetKey:null,
    triangles:visible?detail.triangles:0,
    meshes:visible?detail.meshes:0,
    heroError:state?.heroError||null};
  if (visible && detail.variant==='porsche-preview') {
    status.porsche=porschePreviewMeta(detail);
  }
  return status;
}

export function getDetailedCarCockpitSeat(group) {
  const detail=cars.get(group)?.detail;
  if (!detail?.root?.visible || detail.variant!=='porsche-preview') return null;
  return detail.cockpitSeatLocal || null;
}

export function updateDetailedCarInstruments(group, sample = {}) {
  const detail=cars.get(group)?.detail;
  if (!detail || detail.variant!=='porsche-preview') return null;
  return updatePorschePreviewInstruments(detail, sample);
}

export function getDetailedCarPaintedReadout(group) {
  const detail=cars.get(group)?.detail;
  if (!detail?.root?.visible || detail.variant!=='porsche-preview') return null;
  return getPorschePreviewPaintedReadout(detail);
}

// All listed source materials are exact exterior front-lamp identities.
export function setDetailedHeadlamps(group,off=false){
 const detail=cars.get(group)?.detail;if(!detail||detail.headlampsOff===off||(detail.headlampsOff===undefined&&!off))return;
 if(!detail.headlampBase){detail.headlampBase=new Map();for(const mat of detail.ownedMaterials||[]){if(['light','headlight','mat_body_lamp_low'].includes(mat.name)&&Number.isFinite(mat.emissiveIntensity))detail.headlampBase.set(mat,mat.emissiveIntensity);}}
 for(const [mat,base] of detail.headlampBase)mat.emissiveIntensity=off?0:base;
 detail.headlampsOff=off;
}
export function updateDetailedCar(group, {
  speed = 0, steer = 0, wheelSteer, dt = 0, brake = false, coldStart = 0, handbrake = 0, afterfire = 0,
  acceleration = 0, lateralAcceleration = 0, suspensionActive = false, suspensionAttitude,
} = {}) {
  const state = cars.get(group);
  if(group?.userData)group.userData.exhaustPulse=state?.detail?.root.visible&&
    (state.detail.fire||state.detail.trimKit)?afterfire:0;
  if (!state?.detail?.root.visible) return;
  const safeDt = Math.min(0.25, Math.max(0, Number.isFinite(dt) ? dt : 0));
  const safeSpeed = Number.isFinite(speed) ? speed : 0;
  state.detail.fire?.update(afterfire,safeDt);
  // The front tyres keep rolling as rear brake pressure builds. Both
  // native -Z rigs subtract wheel rotation internally, so compensate only
  // the locked fraction before their existing caster/caliper animations.
  const lock=THREE.MathUtils.smoothstep(Number.isFinite(handbrake)?handbrake:0,.06,.81);
  const native=state.detail.variant==='porsche-preview'||state.detail.variant==='porsche-compact';
  if(native&&lock>0)for(const w of state.detail.wheels){
    if(!w.front)w.angle+=lock*safeSpeed*safeDt/w.radius;
  }
  if (state.detail.variant === 'porsche-preview') {
    updatePorschePreviewInstance(state.detail, {
      speed, steer, wheelSteer, dt, brake,
      acceleration, lateralAcceleration, suspensionActive, suspensionAttitude,
    });
    return;
  }
  if(state.detail.variant==='porsche-compact'){updatePorscheCompactInstance(state.detail,{speed,steer,wheelSteer,dt,brake});return;}
  const safeSteer = Math.max(-1, Math.min(1, Number.isFinite(steer) ? steer : 0));
  for (const w of state.detail.wheels) {
    // In +Z source coordinates the wheel roll sign is positive when moving forward.
    w.angle = (w.angle + safeSpeed * safeDt * (w.front?1:1-lock) / w.radius) % tau;
    yawQ.setFromAxisAngle(yAxis, w.front ? (Number.isFinite(wheelSteer)?-Math.max(-.55,Math.min(.55,wheelSteer)):-safeSteer * 0.36) : 0);
    rollQ.setFromAxisAngle(xAxis, w.angle);
    w.node.quaternion.copy(w.base).multiply(yawQ).multiply(rollQ);
  }
  animateBody(state.detail.body, acceleration, lateralAcceleration, safeDt, !!suspensionActive, suspensionAttitude);
  state.detail.trimKit?.update(brake,safeSpeed,safeDt,coldStart,afterfire,suspensionActive);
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
