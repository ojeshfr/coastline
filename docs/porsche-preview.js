/**
 * Coastline V39 — Private authentic Porsche 992 Turbo S preview module.
 * Isolated from APPROVED_BUDGET / APPROVED_EXTERIORS in realcars.js.
 *
 * Asset provenance (private prototype only — do not publish or claim licensed rights):
 * - Original: "Porsche 911 with interior" by n.brizitskaya, CC BY 4.0
 *   https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75
 * - Adaptation: Antaurora Vettura (textures, logo omission, simplification)
 *   https://vettura.staticgrove.net/en/vehicles/porsche/911-turbo-s
 */
import * as THREE from './vendor/three.module.js';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';
import { roadY, roadPitch, roadRoll } from './road.js';
import {
  buildPorscheInstruments,
  updatePorscheInstruments,
  getPorschePaintedReadout,
  porscheInstrumentsMeta,
  disposePorscheInstruments,
} from './porsche-instruments.js';

export const PORSCHE_PREVIEW_QUERY_PARAM = 'porschePreview';
export const PORSCHE_PREVIEW_ASSET = Object.freeze({
  key: 'apex-porsche-992-turbo-s-preview',
  file: 'porsche-992-turbo-s-preview.glb',
  bytes: 15920204,
  hash: '95de46cf861c957840d5e20c0863bcd7ff079462f20bd388da8e2bfbe48d75dc',
  triangles: 281280,
  meshes: 136,
  nodes: 164,
  maxBufferViews: 2048,
  maxAccessors: 4096,
  maxImages: 64,
  maxTextures: 64,
  maxMaterials: 128,
  wheelNames: Object.freeze(['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']),
  wheelPivots: Object.freeze({
    wheel_fl: Object.freeze([-0.7785, 0.336, -1.2255]),
    wheel_fr: Object.freeze([0.7785, 0.336, -1.2255]),
    wheel_rl: Object.freeze([-0.7848, 0.3535, 1.2257]),
    wheel_rr: Object.freeze([0.7848, 0.3535, 1.2257]),
  }),
  steeringPivot: Object.freeze([-0.3399, 0.8005, -0.2225]),
  // Driver eye offset from steering wheel pivot in native -Z-forward metres:
  // centered on wheel X, +0.25m above hub (below roof liner, over top rim),
  // +0.50m rearward toward driver headrest.
  cockpitEyeOffset: Object.freeze([0, 0.25, 0.50]),
  bounds: Object.freeze({
    minSize: Object.freeze([1.6, 0.95, 3.8]),
    maxSize: Object.freeze([2.5, 1.7, 5.4]),
    maxGroundOffset: 0.15,
  }),
  allowedImageTypes: Object.freeze(['image/png', 'image/jpeg', 'image/webp']),
  blockedExtensions: Object.freeze([
    'KHR_draco_mesh_compression',
    'EXT_meshopt_compression',
    'KHR_texture_basisu',
  ]),
  // Legacy preview tune; independent garage instances expose their own fictional tune.
  tuneNote: 'existing apex tune (not exact Porsche)',
  attribution: Object.freeze({
    artist: 'n.brizitskaya',
    title: 'Porsche 911 with interior',
    license: 'CC BY 4.0',
    sourceUrl: 'https://sketchfab.com/3d-models/porsche-911-with-interior-877b1bc1739f4a2bb65d62fd7ffd9f75',
    adaptation: 'Antaurora Vettura (textures, logo omission, simplification)',
    adaptationUrl: 'https://vettura.staticgrove.net/en/vehicles/porsche/911-turbo-s',
    privatePrototypeOnly: false,
    optInPreview: true,
    licenseUrl: 'https://creativecommons.org/licenses/by/4.0/',
    modifications: 'Coastline selective mesh reduction, badge removal, blank plate, atlas patch, gameplay cockpit and rig adaptation',
  }),
});

const WHEEL_NAME_RE = /^wheel_(fl|fr|rl|rr)$/;
const PORSCHE_SOURCE_ROOT_NAME = 'porsche_911_turbo_s_root';
const PORSCHE_BODY_NODE_NAME = 'body';
const PORSCHE_HUB_BY_WHEEL = Object.freeze({
  wheel_fl: 'hub_fl',
  wheel_fr: 'hub_fr',
  wheel_rl: 'hub_rl',
  wheel_rr: 'hub_rr',
});
const PORSCHE_HUB_NAMES = Object.freeze(Object.values(PORSCHE_HUB_BY_WHEEL));
const PORSCHE_HUB_MESH_NAMES = Object.freeze([
  'backing_brake',
  'black_metal',
  'caliper',
  'plastic_brake',
]);
const PORSCHE_HUB_MESH_SET = new Set(PORSCHE_HUB_MESH_NAMES);
// V5 authored hub origins are offset from the wheel pivots. Validate the
// measured per-wheel delta instead of moving the original geometry.
const PORSCHE_HUB_OFFSET_BY_WHEEL = Object.freeze({
  wheel_fl: [-0.0342, 0.0358, 0.1348],
  wheel_fr: [ 0.0342, 0.0358, 0.1348],
  wheel_rl: [-0.0224,-0.0462,-0.1188],
  wheel_rr: [ 0.0224,-0.0462,-0.1188],
});
const PORSCHE_HUB_OFFSET_TOLERANCE_M = 0.005;
const CALIPER_RE = /caliper/i;
const ROTATING_WHEEL_RE = /disc|rotor|tyre|tire|rim|spoke|hub|lug|bolt/i;
const STEERING_NAME_RE = /steer|volant/i;
const PAINT_RE = /paint|carpaint|car_body|body_paint|exterior_paint|coat/i;
const LEATHER_RE = /leather|skin|alcantara|suede|hide|upholst/i;
const CARBON_RE = /carbon|(^|[^a-z])cf([^a-z]|$)/i;
const GLASS_RE = /glass|windshield|windscreen|window|glazing|lens/i;
const LAMP_COVER_RE = /lens|lamp_?glass|lamp_?cover|headlight_?glass|head_?lamp_?glass|tail_?glass|tail_?lens|brake_?glass|brake_?lens|light_?glass|light_?cover|clear_?lens|lens_?clear|mat_body_lamp_(?:glass|cover|lens)/i;
const LAMP_MESH_HINT_RE = /lamp|light|headlight|taillight|brake_?light|signal|indicator/i;
const CABIN_GLASS_RE = /windshield|windscreen|window|rear_?glass|side_?glass/i;
const MIRROR_RE = /mirror/i;
const MIRROR_HOUSING_RE = /housing|cap|arm|base|mount|cover|frame/i;
const INTERIOR_PROTECT_RE = /(^mat_cab_|interior|cabin|cockpit|dash|console|seat|carpet|headliner|roof_?liner|door_?card|stitch|rear_?view)/i;
const RUBBER_RE = /rubber|tyre|tire|weatherstrip|seal|gasket|mudflap/i;
const DARK_TRIM_RE = /trim|plastic|matte_?black|black_?plastic|grille|grill|vent|splitter|diffuser|bezel|moulding|molding|wiper|underbody|wheel_?well|arch_?liner|skirt/i;
const METAL_RE = /chrome|metal|alum|alloy|steel|silver|exhaust|muffler|(?:^|_)rim(?:_|$)|spoke|disc|rotor|lug|bolt/i;
const SCREEN_RE = /screen|display|cluster|infotain|gauge|meter|dial|cockpit_ui|lcd|oled/i;
const TAIL_LAMP_RE = /tail|brake_?light|brake_?lamp|rear_?light|stop_?light|taillight/i;
const TAIL_EXCLUDE_RE = /caliper|disc|rotor|pad|hood|body|glass|clear|lens_clear|carbon|leather/i;
const RED_LAMP_HINT_RE = /emissive.*red|red.*light|light.*red|accent/i;

const SUSPENSION_APEX = Object.freeze({
  pitchGain: 0.0019,
  rollGain: 0.0030,
  pitchMax: 0.022,
  rollMax: 0.030,
  rate: 9.0,
});

const TAU = Math.PI * 2;
const xAxis = new THREE.Vector3(1, 0, 0);
const yAxis = new THREE.Vector3(0, 1, 0);
const yawQ = new THREE.Quaternion();
const rollQ = new THREE.Quaternion();
const steerQ = new THREE.Quaternion();
const tmpVec = new THREE.Vector3();
const tmpBox = new THREE.Box3();
const tmpEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const loader = new GLTFLoader();
let cachedJob = null;
let cachedFailed = false;

const signedLimit = (n, max) => Math.max(-max, Math.min(max, n));

/** Parse strict opt-in query parameter (?porschePreview=1). */
export function isPorschePreviewRequested(search = globalThis.location?.search || '') {
  try {
    return new URLSearchParams(search).get(PORSCHE_PREVIEW_QUERY_PARAM) === '1';
  } catch {
    return false;
  }
}

/**
 * Use the detailed 911 for the independent desktop High garage/drive entry.
 * Legacy callers may explicitly opt-in with the former apex ID; the normal game does not.
 */
export function canUsePorschePreview({
  optIn = false,
  id = '',
  quality = 'high',
  heroQuality = quality,
  garage = false,
  mobile = false,
  fallback = false,
} = {}) {
  return !!(
    (id === 'porsche' || (optIn === true && id === 'apex')) &&
    !mobile &&
    !fallback &&
    quality === 'high' &&
    (garage || heroQuality === 'high')
  );
}

/** Reset only the cached promise/failure state (used on explicit retry or tests). */
export function resetPorschePreviewCache() {
  cachedJob = null;
  cachedFailed = false;
}

/**
 * Validate raw GLB container, embedded-only resources, buffer/view/image/texture
 * bounds, primitive modes, wheel nodes, mesh and triangle instance counts.
 */
export function validatePorschePreviewGlb(buffer) {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength !== PORSCHE_PREVIEW_ASSET.bytes) {
    throw new Error('Porsche preview GLB size invalid');
  }
  const view = new DataView(buffer);
  if (
    view.getUint32(0, true) !== 0x46546c67 ||
    view.getUint32(4, true) !== 2 ||
    view.getUint32(8, true) !== buffer.byteLength ||
    view.getUint32(16, true) !== 0x4e4f534a
  ) {
    throw new Error('Porsche preview GLB header invalid');
  }
  const jsonLen = view.getUint32(12, true);
  const binStart = 20 + jsonLen;
  if (
    !jsonLen ||
    jsonLen % 4 !== 0 ||
    binStart + 8 > buffer.byteLength ||
    view.getUint32(binStart + 4, true) !== 0x004e4942
  ) {
    throw new Error('Porsche preview GLB chunk invalid');
  }
  const binLen = view.getUint32(binStart, true);
  if (binStart + 8 + binLen !== buffer.byteLength) {
    throw new Error('Porsche preview GLB BIN length invalid');
  }

  let doc;
  try {
    doc = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLen)));
  } catch {
    throw new Error('Porsche preview GLB JSON invalid');
  }
  if (!doc || typeof doc !== 'object' || Array.isArray(doc)) {
    throw new Error('Porsche preview GLB root invalid');
  }

  // Only one embedded binary buffer allowed; reject external or data URIs.
  if (
    !Array.isArray(doc.buffers) ||
    doc.buffers.length !== 1 ||
    !Number.isInteger(doc.buffers[0]?.byteLength) ||
    doc.buffers[0].byteLength < 1 ||
    doc.buffers[0].byteLength > binLen ||
    binLen - doc.buffers[0].byteLength > 3
  ) {
    throw new Error('Porsche preview GLB embedded buffer invalid');
  }
  const bufferByteLength = doc.buffers[0].byteLength;
  if (doc.buffers[0].uri != null) {
    throw new Error('External Porsche GLB resource rejected');
  }

  // Reject unbundled compression extensions.
  const requiredExts = Array.isArray(doc.extensionsRequired) ? doc.extensionsRequired : [];
  for (const ext of requiredExts) {
    if (PORSCHE_PREVIEW_ASSET.blockedExtensions.includes(ext)) {
      throw new Error('Unsupported required Porsche GLB extension: ' + ext);
    }
  }

  // Validate bufferViews stay inside the single embedded buffer.
  const bufferViews = doc.bufferViews;
  if (!Array.isArray(bufferViews) || !bufferViews.length || bufferViews.length > PORSCHE_PREVIEW_ASSET.maxBufferViews) {
    throw new Error('Porsche preview GLB bufferViews invalid');
  }
  for (const bv of bufferViews) {
    const offset = bv?.byteOffset ?? 0;
    if (
      !bv ||
      bv.buffer !== 0 ||
      !Number.isInteger(offset) ||
      offset < 0 ||
      !Number.isInteger(bv.byteLength) ||
      bv.byteLength < 1 ||
      offset + bv.byteLength > bufferByteLength
    ) {
      throw new Error('Porsche preview GLB bufferView bounds invalid');
    }
  }

  // Validate embedded images: zero URIs, valid bufferView and safe raster MIME.
  const images = Array.isArray(doc.images) ? doc.images : [];
  if (images.length > PORSCHE_PREVIEW_ASSET.maxImages) {
    throw new Error('Porsche preview GLB image count exceeds limit');
  }
  for (const im of images) {
    if (!im || im.uri != null) {
      throw new Error('External Porsche GLB resource rejected');
    }
    if (
      !Number.isInteger(im.bufferView) ||
      im.bufferView < 0 ||
      im.bufferView >= bufferViews.length ||
      !PORSCHE_PREVIEW_ASSET.allowedImageTypes.includes(im.mimeType)
    ) {
      throw new Error('Porsche preview GLB embedded image invalid');
    }
  }

  // Validate textures reference valid embedded images.
  const textures = Array.isArray(doc.textures) ? doc.textures : [];
  if (textures.length > PORSCHE_PREVIEW_ASSET.maxTextures) {
    throw new Error('Porsche preview GLB texture count exceeds limit');
  }
  for (const tex of textures) {
    if (!tex || typeof tex !== 'object') {
      throw new Error('Porsche preview GLB texture invalid');
    }
    if (tex.source != null && (!Number.isInteger(tex.source) || tex.source < 0 || tex.source >= images.length)) {
      throw new Error('Porsche preview GLB texture source invalid');
    }
    const webpSource = tex.extensions?.EXT_texture_webp?.source;
    if (webpSource != null && (!Number.isInteger(webpSource) || webpSource < 0 || webpSource >= images.length)) {
      throw new Error('Porsche preview GLB webp texture source invalid');
    }
  }

  const materials = Array.isArray(doc.materials) ? doc.materials : [];
  if (materials.length > PORSCHE_PREVIEW_ASSET.maxMaterials) {
    throw new Error('Porsche preview GLB material count exceeds limit');
  }

  const accessors = doc.accessors;
  if (!Array.isArray(accessors) || !accessors.length || accessors.length > PORSCHE_PREVIEW_ASSET.maxAccessors) {
    throw new Error('Porsche preview GLB accessors invalid');
  }

  const meshes = doc.meshes;
  if (!Array.isArray(meshes) || !meshes.length) {
    throw new Error('Porsche preview GLB meshes missing');
  }
  const meshTris = new Array(meshes.length).fill(0);
  let primCount = 0;
  for (let i = 0; i < meshes.length; i++) {
    const prims = meshes[i]?.primitives;
    if (!Array.isArray(prims) || !prims.length) {
      throw new Error('Porsche preview GLB mesh primitives invalid');
    }
    let tris = 0;
    for (const prim of prims) {
      const mode = prim?.mode ?? 4;
      const accessorIndex = prim?.indices ?? prim?.attributes?.POSITION;
      const accessor = Number.isInteger(accessorIndex) ? accessors[accessorIndex] : null;
      if (mode !== 4 || !Number.isInteger(accessor?.count) || accessor.count < 3 || accessor.count % 3 !== 0) {
        throw new Error('Porsche preview GLB primitive invalid');
      }
      primCount++;
      tris += accessor.count / 3;
    }
    meshTris[i] = tris;
  }

  const nodes = doc.nodes;
  if (!Array.isArray(nodes) || nodes.length < 4 || nodes.length > PORSCHE_PREVIEW_ASSET.nodes) {
    throw new Error('Porsche preview GLB node count invalid');
  }

  const wheelFound = new Map();
  let nodeTriangles = 0;
  for (const node of nodes) {
    if (!node || typeof node !== 'object') {
      throw new Error('Porsche preview GLB node invalid');
    }
    if (WHEEL_NAME_RE.test(node.name || '')) {
      wheelFound.set(node.name, (wheelFound.get(node.name) || 0) + 1);
    }
    if (node.mesh != null) {
      if (!Number.isInteger(node.mesh) || node.mesh < 0 || node.mesh >= meshes.length) {
        throw new Error('Porsche preview GLB node mesh index invalid');
      }
      nodeTriangles += meshTris[node.mesh];
    }
  }
  if (
    wheelFound.size !== 4 ||
    PORSCHE_PREVIEW_ASSET.wheelNames.some(name => wheelFound.get(name) !== 1)
  ) {
    throw new Error('Porsche preview GLB wheel hierarchy invalid');
  }

  // Count scene-instanced triangles with cycle protection.
  let sceneTriangles = 0;
  let sceneValid = false;
  const activeScene = Array.isArray(doc.scenes) ? doc.scenes[doc.scene ?? 0] : null;
  if (activeScene && Array.isArray(activeScene.nodes)) {
    sceneValid = true;
    const activePath = new Set();
    let visits = 0;
    const visit = idx => {
      if (!Number.isInteger(idx) || idx < 0 || idx >= nodes.length) {
        throw new Error('Porsche preview GLB scene node index invalid');
      }
      if (activePath.has(idx) || ++visits > PORSCHE_PREVIEW_ASSET.nodes * 4) {
        throw new Error('Porsche preview GLB node cycle invalid');
      }
      activePath.add(idx);
      const node = nodes[idx];
      if (node.mesh != null) sceneTriangles += meshTris[node.mesh];
      if (Array.isArray(node.children)) {
        for (const childIdx of node.children) visit(childIdx);
      }
      activePath.delete(idx);
    };
    for (const rootIdx of activeScene.nodes) visit(rootIdx);
  }

  const trianglesOk = sceneValid
    ? sceneTriangles === PORSCHE_PREVIEW_ASSET.triangles || nodeTriangles === PORSCHE_PREVIEW_ASSET.triangles
    : nodeTriangles === PORSCHE_PREVIEW_ASSET.triangles;
  const meshesOk =
    meshes.length === PORSCHE_PREVIEW_ASSET.meshes || primCount === PORSCHE_PREVIEW_ASSET.meshes;

  if (!trianglesOk || !meshesOk) {
    throw new Error('Porsche preview GLB topology manifest mismatch');
  }

  return doc;
}

export async function verifyPorschePreviewHash(buffer) {
  if (!globalThis.crypto?.subtle?.digest) {
    throw new Error('Porsche preview SHA-256 verification unavailable');
  }
  const digest = new Uint8Array(await globalThis.crypto.subtle.digest('SHA-256', buffer));
  const hex = Array.from(digest, b => b.toString(16).padStart(2, '0')).join('');
  if (hex !== PORSCHE_PREVIEW_ASSET.hash) {
    throw new Error('Porsche preview SHA-256 mismatch');
  }
  return hex;
}

async function boundedAssetBytes(response, limit) {
  const headerLen = Number(response.headers?.get?.('content-length'));
  if (Number.isFinite(headerLen) && headerLen > limit) {
    throw new Error('Porsche preview exceeds byte budget');
  }
  if (!response.body?.getReader) {
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > limit) {
      throw new Error('Porsche preview exceeds byte budget');
    }
    return bytes;
  }
  const reader = response.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > limit) {
        await reader.cancel();
        throw new Error('Porsche preview exceeds byte budget');
      }
      chunks.push(value);
    }
    const output = new Uint8Array(total);
    let offset = 0;
    for (const chunk of chunks) {
      output.set(chunk, offset);
      offset += chunk.byteLength;
    }
    return output.buffer;
  } finally {
    reader.releaseLock();
  }
}

export function disposeRejectedPorscheScene(scene) {
  const geos = new Set();
  const mats = new Set();
  const maps = new Set();
  const images = new Set();
  scene?.traverse(n => {
    if (!n.isMesh) return;
    if (n.geometry) geos.add(n.geometry);
    const list = Array.isArray(n.material) ? n.material : [n.material];
    for (const m of list) {
      if (!m) continue;
      mats.add(m);
      for (const v of Object.values(m)) {
        if (v?.isTexture) {
          maps.add(v);
          if (v.image?.close) images.add(v.image);
        }
      }
    }
  });
  for (const g of geos) g.dispose?.();
  for (const t of maps) t.dispose?.();
  for (const m of mats) m.dispose?.();
  for (const im of images) im.close?.();
}

export function validateLoadedPorscheScene(scene) {
  if (!scene?.isObject3D) {
    throw new Error('Porsche preview scene missing');
  }
  scene.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(scene, true);
  const size = box.getSize(new THREE.Vector3());
  if (![...size.toArray(), ...box.min.toArray()].every(Number.isFinite)) {
    throw new Error('Porsche preview bounds non-finite');
  }
  const { minSize, maxSize, maxGroundOffset } = PORSCHE_PREVIEW_ASSET.bounds;
  if (
    size.x < minSize[0] || size.x > maxSize[0] ||
    size.y < minSize[1] || size.y > maxSize[1] ||
    size.z < minSize[2] || size.z > maxSize[2] ||
    Math.abs(box.min.y) > maxGroundOffset
  ) {
    throw new Error('Porsche preview scene bounds invalid');
  }

  let meshes = 0;
  let triangles = 0;
  const wheels = [];
  const wheelNames = new Set();
  scene.traverse(node => {
    if (WHEEL_NAME_RE.test(node.name || '')) {
      wheels.push(node);
      wheelNames.add(node.name);
    }
    if (!node.isMesh) return;
    meshes++;
    const geom = node.geometry;
    const pos = geom?.attributes?.position;
    if (!pos || !pos.array) {
      throw new Error('Porsche preview mesh missing position attribute');
    }
    for (let i = 0; i < pos.array.length; i++) {
      if (!Number.isFinite(pos.array[i])) {
        throw new Error('Porsche preview mesh contains non-finite vertex');
      }
    }
    if (geom.index?.array) {
      for (let i = 0; i < geom.index.array.length; i++) {
        const idx = geom.index.array[i];
        if (!Number.isFinite(idx) || idx < 0 || idx >= pos.count) {
          throw new Error('Porsche preview mesh index out of range');
        }
      }
    }
    const count = geom.index?.count ?? pos.count;
    if (count < 3 || count % 3 !== 0) {
      throw new Error('Porsche preview mesh triangle count invalid');
    }
    triangles += count / 3;
  });

  if (triangles !== PORSCHE_PREVIEW_ASSET.triangles) {
    throw new Error('Loaded Porsche preview topology mismatch');
  }
  if (wheels.length !== 4 || wheelNames.size !== 4) {
    throw new Error('Loaded Porsche preview wheel hierarchy invalid');
  }
  for (const wheel of wheels) {
    const expected = PORSCHE_PREVIEW_ASSET.wheelPivots[wheel.name];
    wheel.getWorldPosition(tmpVec);
    scene.worldToLocal(tmpVec);
    if (
      !tmpVec.toArray().every(Number.isFinite) ||
      tmpVec.toArray().some((v, i) => Math.abs(v - expected[i]) > 0.025)
    ) {
      throw new Error('Loaded Porsche preview wheel pivot mismatch: ' + wheel.name + ' actual ' + tmpVec.toArray().join(',') + ' expected ' + expected.join(','));
    }
  }

  return { box, size, triangles, meshes, wheels };
}

/** Load, validate, hash-verify and cache the single shared Porsche GLB source. */
export function loadPorschePreviewAsset({ retry = false } = {}) {
  if (retry && cachedFailed) {
    cachedJob = null;
    cachedFailed = false;
  }
  if (cachedJob) return cachedJob;

  const url = new URL('./assets/cars/' + PORSCHE_PREVIEW_ASSET.file, import.meta.url);
  const job = (async () => {
    const response = await fetch(url, {
      mode: 'same-origin',
      credentials: 'same-origin',
      redirect: 'error',
    });
    if (!response.ok) {
      throw new Error('Porsche preview unavailable (' + response.status + ')');
    }
    const bytes = await boundedAssetBytes(response, PORSCHE_PREVIEW_ASSET.bytes);
    validatePorschePreviewGlb(bytes);
    await verifyPorschePreviewHash(bytes);
    const gltf = await loader.parseAsync(bytes, '');
    try {
      // The source pack adds a 180° display rotation to the named root.
      // Undo only that exact authored transform: Coastline already uses native -Z forward.
      const modelRoot = gltf.scene.getObjectByName('porsche_911_turbo_s_root');
      if (!modelRoot || modelRoot.parent !== gltf.scene ||
          Math.abs(modelRoot.quaternion.x) > 1e-6 || Math.abs(modelRoot.quaternion.z) > 1e-6 ||
          Math.abs(modelRoot.quaternion.w) > 1e-6 || Math.abs(Math.abs(modelRoot.quaternion.y) - 1) > 1e-6) {
        throw new Error('Porsche preview source root orientation mismatch');
      }
      modelRoot.quaternion.identity();
      const checked = validateLoadedPorscheScene(gltf.scene);
      return {
        scene: gltf.scene,
        box: checked.box,
        size: checked.size,
        triangles: checked.triangles,
        meshes: checked.meshes,
        variant: 'porsche-preview',
        assetKey: PORSCHE_PREVIEW_ASSET.key,
      };
    } catch (error) {
      disposeRejectedPorscheScene(gltf.scene);
      throw error;
    }
  })();

  cachedJob = job;
  job.catch(() => {
    if (cachedJob === job) cachedFailed = true;
  });
  return job;
}

function classifyMaterialRole(mat, meshName, meshCenter) {
  const matName = String(mat?.name || '');
  const meshLabel = String(meshName || '');
  const label = matName + ' ' + meshLabel;

  if (SCREEN_RE.test(label)) return 'screen';
  if (/^mat_body_lamp_(?:brake|tail)$/.test(matName)) return 'brakeLamp';
  if (LAMP_COVER_RE.test(matName) && !INTERIOR_PROTECT_RE.test(matName)) return 'lampCover';
  if (TAIL_LAMP_RE.test(label) && !TAIL_EXCLUDE_RE.test(label)) return 'brakeLamp';
  if (RED_LAMP_HINT_RE.test(label) && !TAIL_EXCLUDE_RE.test(label) && meshCenter.z > 1.2 && meshCenter.y > 0.35) {
    return 'brakeLamp';
  }
  if (MIRROR_RE.test(matName) && !MIRROR_HOUSING_RE.test(label) && !INTERIOR_PROTECT_RE.test(label)) {
    return 'mirror';
  }
  if (GLASS_RE.test(matName) && !MIRROR_RE.test(matName)) {
    if (LAMP_MESH_HINT_RE.test(meshLabel) && !CABIN_GLASS_RE.test(label)) return 'lampCover';
    return 'glass';
  }
  if (CARBON_RE.test(matName)) return 'carbon';
  if (LEATHER_RE.test(matName)) return 'leather';
  if (PAINT_RE.test(matName) && !INTERIOR_PROTECT_RE.test(matName) && !/leather|carbon|glass|screen|rubber|tire|tyre|caliper/i.test(matName)) {
    return 'paint';
  }
  if (GLASS_RE.test(meshLabel) && !MIRROR_RE.test(meshLabel) && !SCREEN_RE.test(meshLabel)) {
    if (LAMP_MESH_HINT_RE.test(meshLabel) && !CABIN_GLASS_RE.test(label)) return 'lampCover';
    return 'glass';
  }
  if (INTERIOR_PROTECT_RE.test(matName) || INTERIOR_PROTECT_RE.test(meshLabel)) return 'other';
  if (RUBBER_RE.test(matName)) return 'rubber';
  if (METAL_RE.test(matName) && !/caliper|brake_?pad|backing|plastic/i.test(matName)) return 'metal';
  if (DARK_TRIM_RE.test(matName) && !/caliper|brake/i.test(matName)) return 'darkTrim';
  return 'other';
}

function cloneAsPhysical(mat) {
  if (mat.isMeshPhysicalMaterial) return mat.clone();
  return new THREE.MeshPhysicalMaterial({
    name: mat.name,
    color: mat.color ? mat.color.clone() : new THREE.Color(0xffffff),
    map: mat.map || null,
    normalMap: mat.normalMap || null,
    normalMapType: mat.normalMapType,
    normalScale: mat.normalScale ? mat.normalScale.clone() : new THREE.Vector2(1, 1),
    roughnessMap: mat.roughnessMap || null,
    roughness: Number.isFinite(mat.roughness) ? mat.roughness : 0.5,
    metalnessMap: mat.metalnessMap || null,
    metalness: Number.isFinite(mat.metalness) ? mat.metalness : 0,
    aoMap: mat.aoMap || null,
    aoMapIntensity: Number.isFinite(mat.aoMapIntensity) ? mat.aoMapIntensity : 1,
    emissive: mat.emissive ? mat.emissive.clone() : new THREE.Color(0x000000),
    emissiveMap: mat.emissiveMap || null,
    emissiveIntensity: Number.isFinite(mat.emissiveIntensity) ? mat.emissiveIntensity : 1,
    alphaMap: mat.alphaMap || null,
    alphaTest: mat.alphaTest || 0,
    transparent: !!mat.transparent,
    opacity: Number.isFinite(mat.opacity) ? mat.opacity : 1,
    depthWrite: mat.depthWrite !== false,
    depthTest: mat.depthTest !== false,
    side: mat.side,
    flatShading: !!mat.flatShading,
    vertexColors: !!mat.vertexColors,
    envMapIntensity: Number.isFinite(mat.envMapIntensity) ? mat.envMapIntensity : 1,
  });
}

function refinePorscheMaterial(sourceMat, role) {
  if (!sourceMat?.isMeshStandardMaterial) {
    return sourceMat?.clone ? sourceMat.clone() : sourceMat;
  }
  const hasRoughMap = !!sourceMat.roughnessMap;
  const hasMetalMap = !!sourceMat.metalnessMap;
  let copy;

  if (role === 'paint') {
    copy = cloneAsPhysical(sourceMat);
    copy.clearcoat = Math.max(copy.clearcoat || 0, 1.0);
    copy.clearcoatRoughness = Math.min(Number.isFinite(copy.clearcoatRoughness) ? copy.clearcoatRoughness : 0.08, 0.075);
    copy.ior = 1.5;
    copy.specularIntensity = Math.max(Number.isFinite(copy.specularIntensity) ? copy.specularIntensity : 0.95, 0.95);
    copy.envMapIntensity = 1.15;
    if (!hasMetalMap) {
      copy.metalness = Math.min(Math.max(Number.isFinite(copy.metalness) ? copy.metalness : 0, 0.42), 0.72);
    }
    if (!hasRoughMap) {
      copy.roughness = Math.min(Math.max(copy.roughness, 0.16), 0.28);
    }
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'paint' };
  } else if (role === 'carbon') {
    copy = cloneAsPhysical(sourceMat);
    copy.clearcoat = Math.max(copy.clearcoat || 0, 0.55);
    copy.clearcoatRoughness = 0.16;
    copy.envMapIntensity = 1.0;
    if (!hasRoughMap) {
      copy.roughness = Math.min(Math.max(copy.roughness, 0.28), 0.46);
    }
  } else if (role === 'leather') {
    copy = sourceMat.clone();
    const isSuede = /alcantara|suede/i.test(String(sourceMat.name || ''));
    copy.metalness = Math.min(copy.metalness || 0, 0.05);
    if (!hasRoughMap) {
      copy.roughness = isSuede
        ? Math.min(Math.max(copy.roughness, 0.78), 0.95)
        : Math.min(Math.max(copy.roughness, 0.48), 0.68);
    }
    copy.envMapIntensity = 0.85;
  } else if (role === 'glass') {
    copy = cloneAsPhysical(sourceMat);
    // Avoid expensive extra transmission render passes in driving gameplay.
    if (copy.transmission > 0) {
      copy.transmission = 0;
      copy.transparent = true;
      copy.opacity = Math.min(Number.isFinite(copy.opacity) ? copy.opacity : 0.22, 0.24);
      copy.depthWrite = false;
    } else if (copy.transparent && Number.isFinite(copy.opacity)) {
      copy.opacity = Math.min(copy.opacity, 0.42);
      copy.depthWrite = false;
    }
    if (!hasRoughMap) {
      copy.roughness = Math.min(Number.isFinite(copy.roughness) ? copy.roughness : 0.05, 0.06);
    }
    copy.metalness = Math.min(copy.metalness || 0, 0.06);
    copy.ior = 1.52;
    copy.clearcoat = Math.max(copy.clearcoat || 0, 0.85);
    copy.clearcoatRoughness = 0.05;
    copy.specularIntensity = 1.0;
    copy.envMapIntensity = 1.08;
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'glass' };
  } else if (role === 'lampCover') {
    copy = cloneAsPhysical(sourceMat);
    if (copy.transmission > 0) {
      copy.transmission = 0;
      copy.transparent = true;
      copy.opacity = Math.min(Number.isFinite(copy.opacity) ? copy.opacity : 0.16, 0.18);
      copy.depthWrite = false;
    } else if (copy.transparent && Number.isFinite(copy.opacity)) {
      copy.opacity = Math.min(copy.opacity, 0.28);
      copy.depthWrite = false;
    }
    if (!hasRoughMap) {
      copy.roughness = Math.min(Number.isFinite(copy.roughness) ? copy.roughness : 0.04, 0.05);
    }
    copy.metalness = Math.min(copy.metalness || 0, 0.04);
    copy.ior = 1.5;
    copy.clearcoat = Math.max(copy.clearcoat || 0, 0.92);
    copy.clearcoatRoughness = 0.04;
    copy.specularIntensity = 1.0;
    copy.envMapIntensity = 1.15;
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'lampCover' };
  } else if (role === 'mirror') {
    copy = cloneAsPhysical(sourceMat);
    if (!hasMetalMap) {
      copy.metalness = Math.max(Number.isFinite(copy.metalness) ? copy.metalness : 0, 0.96);
    }
    if (!hasRoughMap) {
      copy.roughness = Math.min(Number.isFinite(copy.roughness) ? copy.roughness : 0.04, 0.05);
    }
    copy.clearcoat = Math.max(copy.clearcoat || 0, 0.8);
    copy.clearcoatRoughness = 0.04;
    copy.envMapIntensity = 1.25;
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'mirror' };
  } else if (role === 'rubber') {
    copy = sourceMat.clone();
    if (!hasMetalMap) {
      copy.metalness = Math.min(Number.isFinite(copy.metalness) ? copy.metalness : 0, 0.04);
    }
    if (!hasRoughMap) {
      copy.roughness = Math.min(Math.max(Number.isFinite(copy.roughness) ? copy.roughness : 0.72, 0.68), 0.88);
    }
    copy.envMapIntensity = 0.65;
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'rubber' };
  } else if (role === 'darkTrim') {
    copy = sourceMat.clone();
    if (!hasMetalMap) {
      copy.metalness = Math.min(Number.isFinite(copy.metalness) ? copy.metalness : 0, 0.08);
    }
    if (!hasRoughMap) {
      copy.roughness = Math.min(Math.max(Number.isFinite(copy.roughness) ? copy.roughness : 0.56, 0.44), 0.66);
    }
    copy.envMapIntensity = 0.75;
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'darkTrim' };
  } else if (role === 'metal') {
    copy = sourceMat.clone();
    const isChrome = /chrome/i.test(String(sourceMat.name || ''));
    if (!hasMetalMap) {
      copy.metalness = Math.max(Number.isFinite(copy.metalness) ? copy.metalness : 0, isChrome ? 0.96 : 0.85);
    }
    if (!hasRoughMap) {
      copy.roughness = isChrome
        ? Math.min(Math.max(Number.isFinite(copy.roughness) ? copy.roughness : 0.10, 0.06), 0.16)
        : Math.min(Math.max(Number.isFinite(copy.roughness) ? copy.roughness : 0.24, 0.18), 0.36);
    }
    copy.envMapIntensity = isChrome ? 1.15 : 1.0;
    copy.userData = { ...(copy.userData || {}), exteriorRole: 'metal' };
  } else if (role === 'screen') {
    copy = sourceMat.clone();
    copy.metalness = 0;
    if (!hasRoughMap) {
      copy.roughness = Math.min(Math.max(copy.roughness || 0.22, 0.16), 0.30);
    }
    copy.envMapIntensity = 0.5;
  } else if (role === 'brakeLamp') {
    copy = cloneAsPhysical(sourceMat);
    const isBlack = (copy.emissive.r + copy.emissive.g + copy.emissive.b) < 0.01;
    if (isBlack && !copy.emissiveMap) {
      copy.emissive.set('#e62012');
    }
    copy.clearcoat = Math.max(copy.clearcoat || 0, 0.75);
    copy.clearcoatRoughness = Math.min(Number.isFinite(copy.clearcoatRoughness) ? copy.clearcoatRoughness : 0.06, 0.06);
    copy.envMapIntensity = 0.95;
    copy.userData = {
      ...(copy.userData || {}),
      exteriorRole: 'brakeLamp',
      baseEmissiveIntensity: Number.isFinite(copy.emissiveIntensity) && copy.emissiveIntensity > 0 ? copy.emissiveIntensity : 0.5,
    };
    copy.emissiveIntensity = copy.userData.baseEmissiveIntensity;
  } else {
    copy = sourceMat.clone();
  }

  return copy;
}

/**
 * V112 cabin finish: exact material + node identities verified against the
 * licensed GLB JSON (qa-private-cabin-glb-manifest.json). Scalars only; source
 * colour atlas, shader type and geometry are unchanged. Gauge/screen covers,
 * inner mirror, plastics and every unlisted cabin material are excluded.
 */
function cabinFinishEntry(nodes, values) {
  return Object.freeze({ nodes: Object.freeze(nodes), values: Object.freeze(values) });
}

export const PORSCHE_CABIN_FINISH = Object.freeze({
  // Matte hide; perforated panels scatter more than smooth hide and trim.
  mat_cab_leather: cabinFinishEntry(['body_leather', 'steering_leather'], { roughness: 0.66, metalness: 0 }),
  mat_cab_seat_leather: cabinFinishEntry(['body_seat_leather'], { roughness: 0.66, metalness: 0 }),
  mat_cab_leather_perf: cabinFinishEntry(['body_leather_perf', 'steering_leather_perf'], { roughness: 0.78, metalness: 0 }),
  mat_cab_seat_leather_perf: cabinFinishEntry(['body_seat_leather_perf'], { roughness: 0.78, metalness: 0 }),
  mat_cab_leather_trim: cabinFinishEntry(['body_leather_trim', 'steering_leather_trim'], { roughness: 0.58, metalness: 0 }),
  // Lacquered weave: dielectric surface under the existing carbon clearcoat.
  mat_cab_carbon: cabinFinishEntry(['body_carbon', 'steering_carbon'], { roughness: 0.3, metalness: 0.08, clearcoatRoughness: 0.1 }),
  // Satin metal for speaker and grille faces.
  mat_cab_speaker: cabinFinishEntry(['body_speaker'], { roughness: 0.36, metalness: 0.72 }),
  mat_cab_grille_in: cabinFinishEntry(['body_grille_in', 'steering_grille_in'], { roughness: 0.44, metalness: 0.45 }),
});

function cabinFinishFor(mat, nodeName) {
  const name = String(mat?.name || '');
  if (!mat?.isMeshStandardMaterial || !Object.hasOwn(PORSCHE_CABIN_FINISH, name)) return null;
  const entry = PORSCHE_CABIN_FINISH[name];
  return entry.nodes.includes(nodeName) ? entry : null;
}

function applyCabinFinish(copy, entry) {
  const { roughness, metalness, clearcoatRoughness } = entry.values;
  // Authored PBR maps, where present, stay authoritative.
  if (!copy.roughnessMap) copy.roughness = roughness;
  if (!copy.metalnessMap) copy.metalness = metalness;
  if (clearcoatRoughness !== undefined && copy.isMeshPhysicalMaterial) {
    copy.clearcoatRoughness = clearcoatRoughness;
  }
}

function isCaliperDescendant(node) {
  let found = false;
  node.traverse(n => {
    if (found) return;
    const name = String(n.name || '');
    if (CALIPER_RE.test(name) && !ROTATING_WHEEL_RE.test(name)) {
      found = true;
      return;
    }
    if (n.isMesh) {
      const mats = Array.isArray(n.material) ? n.material : [n.material];
      for (const m of mats) {
        const mn = String(m?.name || '');
        if (CALIPER_RE.test(mn) && !ROTATING_WHEEL_RE.test(mn)) {
          found = true;
          return;
        }
      }
    }
  });
  return found;
}

function wheelRadiusFor(wheelNode, model, assetMinY) {
  let minY = Infinity;
  let maxY = -Infinity;
  wheelNode.traverse(n => {
    if (!n.isMesh || !n.geometry) return;
    const name = String(n.name || '');
    if (CALIPER_RE.test(name) && !ROTATING_WHEEL_RE.test(name)) return;
    if (!n.geometry.boundingBox) n.geometry.computeBoundingBox();
    tmpBox.copy(n.geometry.boundingBox).applyMatrix4(n.matrixWorld);
    minY = Math.min(minY, tmpBox.min.y);
    maxY = Math.max(maxY, tmpBox.max.y);
  });
  if (Number.isFinite(minY) && Number.isFinite(maxY) && maxY - minY > 0.35) {
    return (maxY - minY) * 0.5;
  }
  wheelNode.getWorldPosition(tmpVec);
  model.worldToLocal(tmpVec);
  return Math.max(0.25, tmpVec.y - assetMinY);
}

function setupWheelRig(wheelNode, model, assetMinY) {
  const front = wheelNode.name === 'wheel_fl' || wheelNode.name === 'wheel_fr';
  const base = wheelNode.quaternion.clone();
  const radius = wheelRadiusFor(wheelNode, model, assetMinY);

  // Preserve any brake caliper children stationary on the wheel knuckle
  // (steering with front wheels, never rolling with the tyre/rim/rotor).
  let rollNode = wheelNode;
  let caliperCount = 0;
  if (wheelNode.children.length) {
    const calipers = [];
    const rolling = [];
    for (const child of wheelNode.children) {
      if (isCaliperDescendant(child)) calipers.push(child);
      else rolling.push(child);
    }
    if (calipers.length && rolling.length) {
      const rollPivot = new THREE.Group();
      rollPivot.name = 'porsche-roll-' + wheelNode.name;
      wheelNode.add(rollPivot);
      for (const part of rolling) rollPivot.add(part);
      rollNode = rollPivot;
      caliperCount = calipers.length;
    }
  }

  return {
    name: wheelNode.name,
    node: wheelNode,
    rollNode,
    front,
    base,
    radius,
    angle: 0,
    caliperCount,
  };
}

function containsAny(node, targets) {
  if (targets.has(node)) return true;
  for (const child of node.children) {
    if (containsAny(child, targets)) return true;
  }
  return false;
}

function isSafeRigidTransform(node) {
  if (!node?.isObject3D) return false;
  const { position, quaternion, scale, matrixWorld } = node;
  if (
    !position.toArray().every(Number.isFinite) ||
    !quaternion.toArray().every(Number.isFinite) ||
    !scale.toArray().every(v => Number.isFinite(v) && v > 0) ||
    !matrixWorld.elements.every(Number.isFinite)
  ) {
    return false;
  }
  const minScale = Math.min(scale.x, scale.y, scale.z);
  const maxScale = Math.max(scale.x, scale.y, scale.z);
  return maxScale - minScale <= 1e-4;
}

function matchVerifiedHubMeshName(child, hubName) {
  if (!child?.isMesh || child.children.length !== 0) return null;
  const name = String(child.name || '');
  if (PORSCHE_HUB_MESH_SET.has(name)) {
    return { part: name, prefixed: false };
  }
  const prefix = hubName + '_';
  if (name.startsWith(prefix)) {
    const tail = name.slice(prefix.length);
    if (PORSCHE_HUB_MESH_SET.has(tail)) {
      return { part: tail, prefixed: true };
    }
  }
  return null;
}

function verifyPorscheHubChildren(hub, hubName) {
  if (!hub || hub.isMesh || hub.children.length !== PORSCHE_HUB_MESH_NAMES.length) {
    return false;
  }
  const seen = new Set();
  let mode = null;
  for (const child of hub.children) {
    const match = matchVerifiedHubMeshName(child, hubName);
    if (!match || !isSafeRigidTransform(child)) return false;
    if (mode === null) mode = match.prefixed;
    else if (mode !== match.prefixed) return false;
    if (seen.has(match.part)) return false;
    seen.add(match.part);
  }
  return seen.size === PORSCHE_HUB_MESH_NAMES.length;
}

/**
 * Safely separate only the four verified exact stationary hub assemblies
 * (`hub_fl`, `hub_fr`, `hub_rl`, `hub_rr`) from `porsche_911_turbo_s_root/body`
 * into wheel-center-pivoted groups on `porsche_911_turbo_s_root` using
 * world-transform-preserving reparenting. Fails closed (returns null with zero
 * scene mutations) for synthetic or unexpected hierarchies.
 */
function separateVerifiedPorscheHubs(host, wheels) {
  if (!host || host.name !== PORSCHE_SOURCE_ROOT_NAME || wheels.length !== 4) return null;
  host.updateWorldMatrix(true, true);
  if (!isSafeRigidTransform(host)) return null;

  const wheelSet = new Set();
  const wheelByName = new Map();
  for (const w of wheels) {
    if (!w?.node || w.node.parent !== host) return null;
    if (!Object.hasOwn(PORSCHE_HUB_BY_WHEEL, w.name) || wheelByName.has(w.name)) return null;
    if (!isSafeRigidTransform(w.node)) return null;
    wheelSet.add(w.node);
    wheelByName.set(w.name, w);
  }
  if (wheelByName.size !== 4) return null;

  const bodyCandidates = host.children.filter(child => !wheelSet.has(child));
  if (bodyCandidates.length !== 1) return null;
  const bodyNode = bodyCandidates[0];
  if (!bodyNode || bodyNode.isMesh || bodyNode.name !== PORSCHE_BODY_NODE_NAME) return null;
  if (!isSafeRigidTransform(bodyNode)) return null;

  const expectedHubSet = new Set(PORSCHE_HUB_NAMES);
  const hubByName = new Map();
  const remainingBodyChildren = [];
  for (const child of bodyNode.children) {
    if (expectedHubSet.has(child.name)) {
      if (hubByName.has(child.name)) return null;
      hubByName.set(child.name, child);
    } else {
      remainingBodyChildren.push(child);
    }
  }
  if (hubByName.size !== PORSCHE_HUB_NAMES.length || !remainingBodyChildren.length) {
    return null;
  }
  // Fail closed if any remaining body child carries wheels or unverified caliper parts.
  for (const child of remainingBodyChildren) {
    if (containsAny(child, wheelSet) || isCaliperDescendant(child)) return null;
  }

  const verified = [];
  const hubLocalPos = new THREE.Vector3();
  const wheelLocalPos = new THREE.Vector3();
  for (const wheel of wheels) {
    const hubName = PORSCHE_HUB_BY_WHEEL[wheel.name];
    const hubNode = hubByName.get(hubName);
    if (!hubNode || !verifyPorscheHubChildren(hubNode, hubName)) return null;
    if (!isSafeRigidTransform(hubNode)) return null;
    hubNode.getWorldPosition(hubLocalPos);
    host.worldToLocal(hubLocalPos);
    wheel.node.getWorldPosition(wheelLocalPos);
    host.worldToLocal(wheelLocalPos);
    if (
      !hubLocalPos.toArray().every(Number.isFinite) ||
      !wheelLocalPos.toArray().every(Number.isFinite) ||
      hubLocalPos.clone().sub(wheelLocalPos).distanceTo(new THREE.Vector3(...PORSCHE_HUB_OFFSET_BY_WHEEL[wheel.name])) > PORSCHE_HUB_OFFSET_TOLERANCE_M
    ) {
      return null;
    }
    verified.push({
      name: hubName,
      wheel,
      node: hubNode,
      front: wheel.front,
    });
  }

  // All invariants passed; reparent each hub onto a wheel-centered pivot on host.
  const hubs = [];
  for (const entry of verified) {
    const pivot = new THREE.Group();
    pivot.name = 'porsche-hub-pivot-' + entry.name;
    pivot.position.copy(entry.wheel.node.position);
    pivot.quaternion.identity();
    pivot.scale.set(1, 1, 1);
    host.add(pivot);
    host.updateWorldMatrix(true, false);
    pivot.updateMatrixWorld(true);
    pivot.attach(entry.node);
    entry.node.updateMatrixWorld(true);
    hubs.push({
      name: entry.name,
      wheelName: entry.wheel.name,
      node: entry.node,
      pivot,
      front: entry.front,
      base: pivot.quaternion.clone(),
    });
  }
  return hubs;
}

function createPorscheBodyRig(wheels, model, asset) {
  if (wheels.length !== 4) return { body: null, hubs: [] };
  const host = wheels[0].node.parent;
  if (!host || wheels.some(w => w.node.parent !== host)) return { body: null, hubs: [] };

  const hubs = separateVerifiedPorscheHubs(host, wheels) || [];
  const wheelSet = new Set(wheels.map(w => w.node));
  const hubPivotSet = new Set(hubs.map(h => h.pivot));
  const panels = host.children.filter(child => {
    if (wheelSet.has(child) || hubPivotSet.has(child) || containsAny(child, wheelSet)) return false;
    if (isCaliperDescendant(child)) return false;
    return true;
  });
  if (!panels.length) return { body: null, hubs };

  const group = new THREE.Group();
  group.name = 'coastline-body-suspension';
  const axleY = wheels.reduce((sum, w) => sum + w.node.position.y, 0) / 4;
  group.position.set(0, axleY + 0.13 * asset.size.y, 0);
  host.add(group);
  group.updateWorldMatrix(true, false);
  for (const panel of panels) {
    if (isSafeRigidTransform(panel)) {
      group.attach(panel);
    } else {
      panel.position.sub(group.position);
      group.add(panel);
    }
  }
  host.updateMatrixWorld(true);
  return {
    body: { group, pitch: 0, roll: 0, profile: SUSPENSION_APEX },
    hubs,
  };
}

function computeSteeringAxis(node, model) {
  // Estimate the steering column tilt around X from vertex distribution in
  // the node's local frame (z = z0 + slope * y => normal (0, -slope, 1)).
  const axis = new THREE.Vector3(0, 0, 1);
  if (!node?.isMesh) return axis;
  const pos = node.geometry?.attributes?.position;
  if (!pos || pos.count < 12) return axis;

  let sumY = 0;
  let sumZ = 0;
  let samples = 0;
  const step = Math.max(1, Math.floor(pos.count / 512));
  for (let i = 0; i < pos.count; i += step) {
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (!Number.isFinite(y) || !Number.isFinite(z)) continue;
    sumY += y;
    sumZ += z;
    samples++;
  }
  if (samples < 6) return axis;
  const meanY = sumY / samples;
  const meanZ = sumZ / samples;
  let varY = 0;
  let covYZ = 0;
  for (let i = 0; i < pos.count; i += step) {
    const dy = pos.getY(i) - meanY;
    const dz = pos.getZ(i) - meanZ;
    if (!Number.isFinite(dy) || !Number.isFinite(dz)) continue;
    varY += dy * dy;
    covYZ += dy * dz;
  }
  if (varY < 1e-6) return axis;
  const slope = Math.max(-0.9, Math.min(0.9, covYZ / varY));
  // Ignore tiny noise when a pivot already carries the column tilt transform.
  if (Math.abs(slope) < 0.04) return axis;
  return axis.set(0, -slope, 1).normalize();
}

function setupSteeringPivot(model, root) {
  const candidates = [];
  const target = new THREE.Vector3(...PORSCHE_PREVIEW_ASSET.steeringPivot);
  model.updateMatrixWorld(true);
  model.traverse(node => {
    const name = String(node.name || '');
    if (WHEEL_NAME_RE.test(name)) return;
    if (!STEERING_NAME_RE.test(name)) return;
    node.getWorldPosition(tmpVec);
    model.worldToLocal(tmpVec);
    const dist = tmpVec.distanceTo(target);
    candidates.push({ node, dist, isGroup: !node.isMesh });
  });
  if (!candidates.length) return null;
  candidates.sort((a, b) => a.dist - b.dist || (b.isGroup ? 1 : 0) - (a.isGroup ? 1 : 0));
  const best = candidates[0];
  if (best.dist > 0.35) {
    // Check mesh bounding center in case node origin sits at (0,0,0) while geometry sits at target.
    const boxCenter = new THREE.Box3().setFromObject(best.node, true).getCenter(new THREE.Vector3());
    model.worldToLocal(boxCenter);
    if (boxCenter.distanceTo(target) > 0.35) return null;
    if (!best.node.parent) return null;
    // Wrap around the known steering pivot so rotation happens around the wheel hub.
    const pivotWorld = target.clone();
    model.localToWorld(pivotWorld);
    const parent = best.node.parent;
    parent.worldToLocal(pivotWorld);
    const wrapper = new THREE.Group();
    wrapper.name = 'porsche-steering-pivot';
    wrapper.position.copy(pivotWorld);
    parent.add(wrapper);
    best.node.position.sub(pivotWorld);
    wrapper.add(best.node);
    const axis = computeSteeringAxis(best.node, model);
    return { node: wrapper, base: wrapper.quaternion.clone(), axis, wrapped: true };
  }
  const axis = computeSteeringAxis(best.node, model);
  return { node: best.node, base: best.node.quaternion.clone(), axis, wrapped: false };
}

/**
 * Instantiate the validated 911 inside the selected player Group.
 * Native GLB forward is -Z, matching Coastline's vehicle forward (-Z), so rotation.y = 0
 * and original shape/wheel pivots remain unstretched.
 */
export function buildPorschePreviewInstance(group, asset, { canvasFactory } = {}) {
  const root = new THREE.Group();
  const newGarageCar=group.userData?.typeId==='porsche';
  const tuneNote=newGarageCar?'independent Coastline 911-style simulation tune (not manufacturer specification)':PORSCHE_PREVIEW_ASSET.tuneNote;
  root.name = newGarageCar?'coastline-detailed-porsche-911':'coastline-detailed-apex-porsche-preview';
  const model = asset.scene.clone(true);
  root.add(model);

  // Preserve original Porsche proportions and native -Z forward orientation.
  root.rotation.set(0, 0, 0);
  root.scale.set(1, 1, 1);

  const center = asset.box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -asset.box.min.y, -center.z);
  root.updateMatrixWorld(true);

  const variants = new Map();
  const ownedMaterials = [];
  const ownedGeometries = [];
  const tailLamps = [];
  const wheelNodes = [];
  const materialReport = {
    paint: [],
    leather: [],
    carbon: [],
    glass: [],
    lampCover: [],
    mirror: [],
    darkTrim: [],
    rubber: [],
    metal: [],
    screen: [],
    brakeLamp: [],
    other: [],
  };
  const recordedNames = new Set();

  function cloneVariant(mat, role, cabinFinish) {
    const key = mat.uuid + ':' + role + (cabinFinish ? ':cabin' : '');
    if (!variants.has(key)) {
      const next = refinePorscheMaterial(mat, role);
      if (cabinFinish) applyCabinFinish(next, cabinFinish);
      variants.set(key, next);
      ownedMaterials.push(next);
      if (role === 'brakeLamp') tailLamps.push(next);
      const label = String(mat.name || '(unnamed)');
      const tag = role + ':' + label;
      if (!recordedNames.has(tag)) {
        recordedNames.add(tag);
        (materialReport[role] || materialReport.other).push(label);
      }
    }
    return variants.get(key);
  }

  model.traverse(node => {
    if (WHEEL_NAME_RE.test(node.name || '')) {
      wheelNodes.push(node);
    }
    if (!node.isMesh) return;
    if (!node.geometry.boundingBox) node.geometry.computeBoundingBox();
    const meshCenter = node.geometry.boundingBox.getCenter(tmpVec).applyMatrix4(node.matrixWorld);
    model.worldToLocal(meshCenter);

    let castsShadow = false;
    let receivesShadow = false;
    const mapMat = mat => {
      if (!mat) return mat;
      const role = classifyMaterialRole(mat, node.name, meshCenter);
      const refined = cloneVariant(mat, role, cabinFinishFor(mat, node.name));
      if (role === 'paint' || role === 'carbon') castsShadow = true;
      if (role !== 'glass' && role !== 'lampCover' && role !== 'screen') receivesShadow = true;
      return refined;
    };

    if (Array.isArray(node.material)) {
      node.material = node.material.map(mapMat);
    } else if (node.material) {
      node.material = mapMat(node.material);
    }

    node.castShadow = castsShadow;
    node.receiveShadow = receivesShadow;
  });

  if (wheelNodes.length !== 4) {
    for (const mat of ownedMaterials) mat.dispose?.();
    throw new Error('Porsche preview instance missing 4 wheels');
  }

  const wheels = wheelNodes.map(w => setupWheelRig(w, model, asset.box.min.y));
  const steering = setupSteeringPivot(model, root);
  const { body, hubs } = createPorscheBodyRig(wheels, model, asset);
  root.updateMatrixWorld(true);

  // Driver eye location in vehicle local coordinates (-Z forward, +Y up).
  const [sx, sy, sz] = PORSCHE_PREVIEW_ASSET.steeringPivot;
  const [ex, ey, ez] = PORSCHE_PREVIEW_ASSET.cockpitEyeOffset;
  const eyeLocalInModel = new THREE.Vector3(sx + ex, sy + ey, sz + ez);
  const vehicleCenterInModel = new THREE.Vector3(center.x, asset.box.min.y, center.z);
  const instruments = buildPorscheInstruments(model, {
    bodyGroup: body?.group || null,
    eyeLocalInModel,
    vehicleCenterInModel,
    canvasFactory,
    carType:newGarageCar?'porsche':'apex',
  });

  const cockpitSeatLocal = new THREE.Vector3(
    model.position.x + sx + ex,
    model.position.y + sy + ey,
    model.position.z + sz + ez
  );

  root.userData.detailVariant = 'porsche-preview';
  root.userData.detailAssetKey = asset.assetKey;
  root.userData.porscheTuneNote = tuneNote;
  root.visible = false;

  return {
    root,
    body,
    wheels,
    hubs,
    steering,
    tailLamps,
    instruments,
    ownedMaterials,
    ownedGeometries,
    cockpitSeatLocal,
    materialReport,
    tuneNote,
    triangles: asset.triangles,
    meshes: asset.meshes,
    variant: 'porsche-preview',
    assetKey: asset.assetKey,
  };
}

function neutralBody(body) {
  if (!body) return;
  body.pitch = 0;
  body.roll = 0;
  body.group.rotation.set(0, 0, 0);
}

/**
 * Update Porsche preview wheels (native -Z forward roll/steer signs, preserving
 * original caster and stationary calipers), steering wheel pivot, tail brake
 * lamps, and sprung body pitch/roll.
 */
export function updatePorschePreviewInstance(detail, {
  speed = 0,
  steer = 0,
  wheelSteer,
  dt = 0,
  brake = false,
  acceleration = 0,
  lateralAcceleration = 0,
  suspensionActive = false,
  suspensionAttitude,
} = {}) {
  if (!detail?.root?.visible) return;
  const safeDt = Math.min(0.25, Math.max(0, Number.isFinite(dt) ? dt : 0));
  const safeSpeed = Number.isFinite(speed) ? speed : 0;
  const safeSteer = Math.max(-1, Math.min(1, Number.isFinite(steer) ? steer : 0));
  const steerYaw = Number.isFinite(wheelSteer)
    ? -Math.max(-0.55, Math.min(0.55, wheelSteer))
    : -safeSteer * 0.36;

  for (const w of detail.wheels) {
    // In native -Z-forward coordinates, forward roll around +X is negative.
    w.angle = (w.angle - (safeSpeed * safeDt) / w.radius) % TAU;
    yawQ.setFromAxisAngle(yAxis, w.front ? steerYaw : 0);
    rollQ.setFromAxisAngle(xAxis, w.angle);
    if (w.rollNode !== w.node) {
      // Calipers remain children of w.node (steer with front knuckle, never roll).
      w.node.quaternion.copy(yawQ).multiply(w.base);
      w.rollNode.quaternion.copy(rollQ);
    } else {
      w.node.quaternion.copy(yawQ).multiply(w.base).multiply(rollQ);
    }
  }

  if (detail.hubs?.length) {
    yawQ.setFromAxisAngle(yAxis, steerYaw);
    for (const h of detail.hubs) {
      if (h.front) {
        h.pivot.quaternion.copy(yawQ).multiply(h.base);
      } else {
        h.pivot.quaternion.copy(h.base);
      }
    }
  }

  if (detail.steering) {
    const wheelAngle = safeSteer === 0 ? 0 : -safeSteer * Math.PI * 0.58;
    steerQ.setFromAxisAngle(detail.steering.axis, wheelAngle);
    detail.steering.node.quaternion.copy(detail.steering.base).multiply(steerQ);
  }

  if (detail.body) {
    if (!suspensionActive) {
      neutralBody(detail.body);
    } else {
      const cfg = detail.body.profile;
      if (suspensionAttitude && Number.isFinite(suspensionAttitude.pitch) && Number.isFinite(suspensionAttitude.roll)) {
        // SuspensionResponse uses +Z-forward signs; negate for native -Z-forward Porsche.
        detail.body.pitch = signedLimit(-suspensionAttitude.pitch, cfg.pitchMax);
        detail.body.roll = signedLimit(-suspensionAttitude.roll, cfg.rollMax);
      } else {
        const a = Number.isFinite(acceleration) ? acceleration : 0;
        const lateral = Number.isFinite(lateralAcceleration) ? lateralAcceleration : 0;
        const targetPitch = signedLimit(a * cfg.pitchGain, cfg.pitchMax);
        const targetRoll = signedLimit(lateral * cfg.rollGain, cfg.rollMax);
        const k = 1 - Math.exp(-cfg.rate * safeDt);
        detail.body.pitch += (targetPitch - detail.body.pitch) * k;
        detail.body.roll += (targetRoll - detail.body.roll) * k;
      }
      detail.body.group.rotation.set(detail.body.pitch, 0, detail.body.roll);
    }
  }

  for (const lamp of detail.tailLamps) {
    const base = lamp.userData?.baseEmissiveIntensity ?? 0.5;
    lamp.emissiveIntensity = brake ? Math.max(2.4, base * 3.5) : base;
  }
}

/** Update per-instance physical cockpit instruments (gated to active High cockpit). */
export function updatePorschePreviewInstruments(detail, sample = {}) {
  if (!detail?.instruments) return null;
  const active = !!(detail.root?.visible && sample.active !== false && sample.quality !== 'low');
  return updatePorscheInstruments(detail.instruments, { ...sample, active });
}

export function getPorschePreviewPaintedReadout(detail) {
  if (!detail?.root?.visible || !detail?.instruments) return null;
  return getPorschePaintedReadout(detail.instruments);
}

/** Dispose only per-instance owned materials/geometries/instrument textures; keep shared GLB source intact. */
export function disposePorschePreviewInstance(detail) {
  if (!detail) return;
  disposePorscheInstruments(detail.instruments);
  for (const mat of detail.ownedMaterials || []) mat.dispose?.();
  for (const geo of detail.ownedGeometries || []) geo.dispose?.();
}

/**
 * Compute world-space driver eye position and look-at target for the authentic
 * Porsche cockpit camera, aligned with road grade, pitch, heading and roll.
 */
export function computePorscheCockpitCamera(seatLocal, sim, {
  shake = 0,
  clock = 0,
  lateral = 0,
  outPos = new THREE.Vector3(),
  outLook = new THREE.Vector3(),
} = {}) {
  if (!seatLocal || !sim || !Number.isFinite(sim.x) || !Number.isFinite(sim.z)) return null;
  const heading = Number.isFinite(sim.heading) ? sim.heading : 0;
  const y = Number.isFinite(sim.y) ? sim.y : roadY(sim.z);
  const pitch = Number.isFinite(sim.roadPitch) ? sim.roadPitch : roadPitch(sim.z, heading);
  const roll = Number.isFinite(sim.roadRoll) ? sim.roadRoll : roadRoll(sim.z, heading);
  const clampedShake = Math.max(0, Math.min(1, Number.isFinite(shake) ? shake : 0));
  const swayX = Math.max(-0.025, Math.min(0.025, -(Number.isFinite(lateral) ? lateral : 0) * 0.003));
  const shX = clampedShake * Math.sin(clock * 43.7) * 0.016;
  const shY = clampedShake * Math.cos(clock * 36.1) * 0.012;
  const shRoll = clampedShake * Math.sin(clock * 38.6) * (0.14 * Math.PI / 180);

  tmpEuler.set(pitch, heading, roll, 'YXZ');
  tmpVec.set(seatLocal.x + swayX + shX, seatLocal.y + shY, seatLocal.z).applyEuler(tmpEuler);
  outPos.set(sim.x + tmpVec.x, y + tmpVec.y, sim.z + tmpVec.z);

  const lookDist = 34;
  const lookX = outPos.x - lookDist * Math.sin(heading);
  const lookZ = outPos.z - lookDist * Math.cos(heading);
  const dy = roadY(lookZ) - roadY(outPos.z);
  // Subtle ~2 degree downward gaze frames road ahead, wheel rim, dash and door.
  outLook.set(lookX, outPos.y + dy - 1.2, lookZ);

  return { position: outPos, lookAt: outLook, roll: roll + shRoll };
}

/** Summarize Porsche preview diagnostics for read-only QA telemetry. */
export function porschePreviewMeta(detail) {
  if (!detail || detail.variant !== 'porsche-preview') return null;
  return {
    tuneNote: detail.tuneNote||PORSCHE_PREVIEW_ASSET.tuneNote,
    cockpitCapable: !!detail.cockpitSeatLocal,
    steeringPivotFound: !!detail.steering,
    steeringPivotWrapped: !!detail.steering?.wrapped,
    brakeLampCount: detail.tailLamps?.length || 0,
    caliperNodesProtected:
      (detail.wheels || []).reduce((sum, w) => sum + (w.caliperCount || 0), 0) +
      (detail.hubs?.length || 0),
    hubAssembliesSeparated: detail.hubs?.length || 0,
    instruments: porscheInstrumentsMeta(detail.instruments),
    materialReport: detail.materialReport || null,
    attribution: PORSCHE_PREVIEW_ASSET.attribution,
  };
}
