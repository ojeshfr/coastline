import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import { GLTFLoader } from './docs/vendor/loaders/GLTFLoader.js';
import { CAR_TYPES, createCar } from './docs/cars.js';
import { Powertrain, POWERTRAIN_PROFILES } from './docs/powertrain.js';
import { stepSpeed } from './docs/driving.js';
import { resolveHudPresentation } from './docs/hud-v8.js';
import {
  PORSCHE_PREVIEW_ASSET,
  canUsePorschePreview,
  buildPorschePreviewInstance,
  updatePorschePreviewInstance,
  updatePorschePreviewInstruments,
  getPorschePreviewPaintedReadout,
  disposePorschePreviewInstance,
  porschePreviewMeta,
  computePorscheCockpitCamera,
} from './docs/porsche-preview.js';
import {
  GAUGE_GATE,
  CENTER_SCREEN_GATE,
  fitPlaneFromPoints,
  extractConnectedComponents,
  buildPorscheInstruments,
  updatePorscheInstruments,
  getPorschePaintedReadout,
  disposePorscheInstruments,
} from './docs/porsche-instruments.js';

const home = path.dirname(fileURLToPath(import.meta.url));
const glbPath = path.join(home, 'docs', 'assets', 'cars', PORSCHE_PREVIEW_ASSET.file);
const porscheBytes = readFileSync(glbPath);
const buf = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const sha256 = b => createHash('sha256').update(b).digest('hex');

function parseImageSize(b) {
  if (b.length >= 24 && b.subarray(0, 8).toString('hex') === '89504e470d0a1a0a' && b.toString('ascii', 12, 16) === 'IHDR') {
    return { width: b.readUInt32BE(16), height: b.readUInt32BE(20) };
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const marker = b[i + 1];
      if (marker === 0xc0 || marker === 0xc2) {
        return { width: b.readUInt16BE(i + 7), height: b.readUInt16BE(i + 5) };
      }
      if (marker === 0xd8 || marker === 0xd9) { i += 2; continue; }
      const len = b.readUInt16BE(i + 2);
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 1, height: 1 };
}

globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => {
  const b = Buffer.from(await blob.arrayBuffer());
  const { width, height } = parseImageSize(b);
  return { width, height, close() {} };
};

// Minimal deterministic Canvas 2D mock capturing text draws and dimensions.
function makeMockCanvasFactory() {
  const created = [];
  const factory = (width, height) => {
    const texts = [];
    const ops = [];
    const makeGrad = () => ({ addColorStop() {} });
    const ctx = {
      font: '',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      clearRect() { texts.length = 0; ops.push('clear'); },
      drawImage() { ops.push('drawImage'); },
      beginPath() {},
      closePath() {},
      moveTo() {},
      lineTo() {},
      quadraticCurveTo() {},
      arc() {},
      fill() {},
      stroke() {},
      fillRect() {},
      fillText(value, x, y) {
        assert.ok(Number.isFinite(x) && Number.isFinite(y), 'non-finite canvas text coord');
        texts.push({ text: String(value), x, y, fillStyle: this.fillStyle, font: this.font });
      },
    };
    ctx.createRadialGradient = makeGrad;
    ctx.createLinearGradient = makeGrad;
    const canvas = {
      width,
      height,
      texts,
      ops,
      getContext(type) { return type === '2d' ? ctx : null; },
    };
    created.push(canvas);
    return canvas;
  };
  return { factory, created };
}

async function loadRealPorscheAsset() {
  assert.equal(porscheBytes.length, PORSCHE_PREVIEW_ASSET.bytes);
  assert.equal(sha256(porscheBytes), PORSCHE_PREVIEW_ASSET.hash);
  const gltf = await new GLTFLoader().parseAsync(buf(porscheBytes), '');
  const modelRoot = gltf.scene.getObjectByName('porsche_911_turbo_s_root');
  assert.ok(modelRoot && modelRoot.parent === gltf.scene);
  modelRoot.quaternion.identity();
  gltf.scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(gltf.scene, true);
  const size = box.getSize(new T.Vector3());
  return {
    scene: gltf.scene,
    box,
    size,
    triangles: PORSCHE_PREVIEW_ASSET.triangles,
    meshes: PORSCHE_PREVIEW_ASSET.meshes,
    assetKey: PORSCHE_PREVIEW_ASSET.key,
  };
}

let passed = 0;
async function test(label, fn) {
  await fn();
  passed++;
  console.log('PASS', label);
}

await test('PCA plane normal inference matches tilted circular disc and faces driver eye', async () => {
  const tilt = 12 * Math.PI / 180;
  const trueNormal = new T.Vector3(0, Math.sin(tilt), Math.cos(tilt)).normalize();
  const center = new T.Vector3(-0.3399, 0.8535, -0.4568);
  const right = new T.Vector3(1, 0, 0);
  const up = new T.Vector3().crossVectors(trueNormal, right).normalize();
  const radius = 0.0508;
  const points = [];
  for (let i = 0; i < 40; i++) {
    const a = (i / 40) * Math.PI * 2;
    const p = center.clone()
      .addScaledVector(right, Math.cos(a) * radius)
      .addScaledVector(up, Math.sin(a) * radius)
      .addScaledVector(trueNormal, (i % 2 === 0 ? 1 : -1) * 0.0005);
    points.push(p);
  }
  const eye = new T.Vector3(-0.3399, 1.0505, 0.2775);
  const fit = fitPlaneFromPoints(points, eye);
  assert.ok(fit);
  assert.equal(fit.usedFallbackNormal, false);
  assert.ok(fit.normal.distanceTo(trueNormal) < 0.01, 'normal mismatch: ' + fit.normal.toArray());
  assert.ok(fit.center.distanceTo(center) < 0.002, 'center mismatch: ' + fit.center.toArray());
  assert.ok(Math.abs(Math.min(fit.uSpan, fit.vSpan) - radius * 2) < 0.002);
  assert.ok(fit.thickness < 0.002);
});

await test('connected-component extraction separates dashboard screen from overhead trim', async () => {
  const geom = new T.BufferGeometry();
  // Component 0: valid center dash screen (x in [-0.04, 0.20], y in [0.76, 0.88], z = -0.38)
  // Component 1: overhead trim glass (x in [-0.15, 0.15], y in [1.08, 1.16], z = -0.26)
  // Component 2: left cluster wing (x in [-0.55, -0.40], y in [0.80, 0.90], z = -0.45)
  const verts = new Float32Array([
    // Center screen quad (2 tris)
    -0.04, 0.76, -0.38,  0.20, 0.76, -0.38,  0.20, 0.88, -0.38,
    -0.04, 0.76, -0.38,  0.20, 0.88, -0.38, -0.04, 0.88, -0.38,
    // Overhead piece quad (2 tris)
    -0.15, 1.08, -0.26,  0.15, 1.08, -0.26,  0.15, 1.16, -0.26,
    -0.15, 1.08, -0.26,  0.15, 1.16, -0.26, -0.15, 1.16, -0.26,
    // Left wing quad (2 tris)
    -0.55, 0.80, -0.45, -0.40, 0.80, -0.45, -0.40, 0.90, -0.45,
    -0.55, 0.80, -0.45, -0.40, 0.90, -0.45, -0.55, 0.90, -0.45,
  ]);
  geom.setAttribute('position', new T.BufferAttribute(verts, 3));
  const mesh = new T.Mesh(geom, new T.MeshStandardMaterial({ name: 'mat_cab_screen_cover' }));
  mesh.name = 'body_screen_cover';
  mesh.updateMatrixWorld(true);

  const eye = new T.Vector3(-0.3399, 1.0505, 0.2775);
  const comps = extractConnectedComponents(mesh, new T.Matrix4(), eye);
  assert.equal(comps.length, 3, 'must split all 3 disconnected pieces');

  const model = new T.Group();
  model.add(mesh);
  const { factory } = makeMockCanvasFactory();
  const state = buildPorscheInstruments(model, {
    eyeLocalInModel: eye,
    vehicleCenterInModel: new T.Vector3(0, 0, 0),
    canvasFactory: factory,
  });
  assert.equal(state.centerScreenMounted, true, 'safe center component should mount');
  assert.equal(state.gaugeMounted, false, 'no gauge cover in synthetic screen test');
  assert.ok(state.screen.info.center[1] < 0.96, 'screen must sit strictly below driver eye');
  assert.ok(state.components.some(c => c.reason === 'overhead-or-eye-level'));
  assert.ok(state.components.some(c => c.reason === 'driver-left-cluster'));
  assert.equal(state.components.filter(c => c.ok).length, 1);
  disposePorscheInstruments(state);
});

function maxMatrixDiff(a, b) {
  let max = 0;
  for (let i = 0; i < 16; i++) {
    const diff = Math.abs(a.elements[i] - b.elements[i]);
    if (diff > max) max = diff;
  }
  return max;
}

function captureRefTree(asset) {
  const refRoot = new T.Group();
  const refModel = asset.scene.clone(true);
  refRoot.add(refModel);
  refRoot.rotation.set(0, 0, 0);
  refRoot.scale.set(1, 1, 1);
  const center = asset.box.getCenter(new T.Vector3());
  refModel.position.set(-center.x, -asset.box.min.y, -center.z);
  refRoot.updateMatrixWorld(true);
  const refHost = refModel.getObjectByName('porsche_911_turbo_s_root');
  const refBody = refHost.getObjectByName('body');
  const refWheels = {};
  const refHubs = {};
  for (const name of ['wheel_fl', 'wheel_fr', 'wheel_rl', 'wheel_rr']) {
    const w = refHost.getObjectByName(name);
    refWheels[name] = { world: w.matrixWorld.clone(), inv: w.matrixWorld.clone().invert() };
  }
  for (const name of ['hub_fl', 'hub_fr', 'hub_rl', 'hub_rr']) {
    const h = refBody.getObjectByName(name);
    refHubs[name] = {
      world: h.matrixWorld.clone(),
      inv: h.matrixWorld.clone().invert(),
      children: h.children.map(c => c.matrixWorld.clone()),
    };
  }
  return {
    root: refRoot,
    model: refModel,
    host: refHost,
    body: refBody,
    bodyWorld: refBody.matrixWorld.clone(),
    wheels: refWheels,
    hubs: refHubs,
  };
}

function assertAllHubsAtRef(detail, ref, label) {
  for (const h of detail.hubs) {
    const r = ref.hubs[h.name];
    assert.ok(r, 'missing reference hub ' + h.name);
    const hubDiff = maxMatrixDiff(h.node.matrixWorld, r.world);
    assert.ok(hubDiff < 1e-6, `${label}: ${h.name} matrix drifted by ${hubDiff}`);
    assert.equal(h.node.children.length, r.children.length, `${label}: ${h.name} child count changed`);
    for (let i = 0; i < h.node.children.length; i++) {
      const childDiff = maxMatrixDiff(h.node.children[i].matrixWorld, r.children[i]);
      assert.ok(childDiff < 1e-6, `${label}: ${h.name} child[${i}] matrix drifted by ${childDiff}`);
    }
  }
}

function isDescendantOf(ancestor, target) {
  let cur = target;
  while (cur) {
    if (cur === ancestor) return true;
    cur = cur.parent;
  }
  return false;
}

await test('actual V5 GLB: round gauge mounts in front of body_gauge_cover with zero clipping and honest screen report', async () => {
  const asset = await loadRealPorscheAsset();
  const ref = captureRefTree(asset);
  const { factory, created } = makeMockCanvasFactory();
  const apexCar = createCar('apex', '#e6a72d');

  // Verify no canvas created when factory omitted (existing Node tests remain safe).
  const headless = buildPorschePreviewInstance(apexCar, asset);
  assert.equal(headless.instruments.mounted, false);
  assert.equal(headless.instruments.reason, 'canvas-unavailable');
  disposePorschePreviewInstance(headless);

  const detail = buildPorschePreviewInstance(apexCar, asset, { canvasFactory: factory });
  const meta = porschePreviewMeta(detail);
  assert.ok(meta.instruments, 'porschePreviewMeta must report instruments');
  assert.ok(detail.body && detail.body.group.name === 'coastline-body-suspension', 'body suspension rig must be created');
  assert.equal(detail.hubs.length, 4, 'all four exact stationary hubs must be separated');
  assert.equal(meta.hubAssembliesSeparated, 4);
  assert.ok(meta.caliperNodesProtected >= 4);
  assert.equal(meta.instruments.gaugeMounted, true, JSON.stringify(meta.instruments));
  assert.ok(created.length >= 2, 'must create static+dynamic gauge canvases');

  const gInfo = meta.instruments.gauge;
  assert.equal(gInfo.coverMesh, 'body_gauge_cover');
  assert.ok(
    gInfo.diameter >= 0.085 && gInfo.diameter <= 0.097,
    'round gauge diameter should be ~0.093 m, got ' + gInfo.diameter
  );
  assert.ok(gInfo.normal[2] > GAUGE_GATE.minNormalZ, 'gauge normal must face driver (+Z): ' + gInfo.normal);
  assert.ok(gInfo.hostName === 'coastline-body-suspension', 'gauge must attach to sprung body rig so suspension moves together, got ' + gInfo.hostName);

  // Confirm gauge plane sits strictly in front of every face vertex of body_gauge_cover (zero clipping).
  detail.root.visible = true;
  detail.root.updateMatrixWorld(true);
  const gaugeMesh = detail.root.getObjectByName('porsche-instrument-round-tach');
  const coverMesh = detail.root.getObjectByName('body_gauge_cover');
  const modelHost = detail.root.getObjectByName('porsche_911_turbo_s_root');
  const bodyNode = detail.root.getObjectByName('body');
  assert.ok(gaugeMesh && coverMesh && modelHost && bodyNode);
  assert.equal(isDescendantOf(detail.body.group, bodyNode), true, 'body node must mount on suspension group');
  assert.equal(isDescendantOf(detail.body.group, coverMesh), true, 'gauge cover must mount on suspension group');
  for (const h of detail.hubs) {
    assert.equal(isDescendantOf(detail.body.group, h.node), false, `${h.name} must not mount on suspension group`);
    assert.equal(isDescendantOf(modelHost, h.node), true, `${h.name} must remain under porsche_911_turbo_s_root`);
    assert.equal(h.pivot.parent, modelHost, `${h.name} pivot must be direct child of porsche_911_turbo_s_root`);
    assert.equal(h.node.children.length, 4, `${h.name} must retain exactly its 4 brake meshes`);
  }
  // Exact independent world matrices before/after reparent at neutral pose.
  assert.ok(maxMatrixDiff(bodyNode.matrixWorld, ref.bodyWorld) < 1e-6, 'body neutral world matrix changed on reparent');
  for (const w of detail.wheels) {
    assert.ok(maxMatrixDiff(w.node.matrixWorld, ref.wheels[w.name].world) < 1e-6, `${w.name} neutral world matrix changed on reparent`);
  }
  assertAllHubsAtRef(detail, ref, 'post-reparent neutral');

  assert.equal(gaugeMesh.material.depthTest, true, 'must obey real depth occlusion behind steering wheel');
  assert.equal(gaugeMesh.material.depthWrite, true);

  const gaugeWorldPos = gaugeMesh.getWorldPosition(new T.Vector3());
  const gaugeWorldQ = gaugeMesh.getWorldQuaternion(new T.Quaternion());
  const gaugeNormalWorld = new T.Vector3(0, 0, 1).applyQuaternion(gaugeWorldQ).normalize();
  const gaugeRightWorld = new T.Vector3(1, 0, 0).applyQuaternion(gaugeWorldQ).normalize();
  const gaugeUpWorld = new T.Vector3(0, 1, 0).applyQuaternion(gaugeWorldQ).normalize();
  const gaugeRadius = gInfo.diameter * 0.5;

  const pos = coverMesh.geometry.attributes.position;
  const v = new T.Vector3();
  const rel = new T.Vector3();
  let minGap = Infinity;
  let checkedFaceVerts = 0;
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(coverMesh.matrixWorld);
    rel.subVectors(v, gaugeWorldPos);
    const r = Math.hypot(rel.dot(gaugeRightWorld), rel.dot(gaugeUpWorld));
    if (r <= gaugeRadius * 1.05) {
      const signedFront = -rel.dot(gaugeNormalWorld); // positive means gauge is in front of cover vertex
      if (signedFront < minGap) minGap = signedFront;
      checkedFaceVerts++;
    }
  }
  assert.ok(checkedFaceVerts >= 6, 'expected cover vertices behind gauge face');
  assert.ok(minGap > 0.0005, 'gauge must clear all cover face vertices (no clipping), minGap=' + minGap);

  // Confirm gauge sits inside cockpit camera forward frustum.
  const sim = { x: 0, z: -100, y: 0, heading: 0, roadPitch: 0, roadRoll: 0 };
  const camPose = computePorscheCockpitCamera(detail.cockpitSeatLocal, sim);
  const camera = new T.PerspectiveCamera(62, 1920 / 1080, 0.07, 3800);
  camera.position.copy(camPose.position);
  camera.lookAt(camPose.lookAt);
  camera.updateMatrixWorld(true);
  const rootPosBefore = detail.root.position.clone();
  detail.root.position.set(sim.x, sim.y, sim.z);
  detail.root.updateMatrixWorld(true);
  const projected = gaugeMesh.getWorldPosition(new T.Vector3()).project(camera);
  assert.ok(Math.abs(projected.x) < 0.9 && Math.abs(projected.y) < 0.9 && projected.z < 1 && projected.z > -1,
    'round gauge must be visible in 1080p cockpit frustum, got NDC ' + projected.toArray());
  detail.root.position.copy(rootPosBefore);
  detail.root.updateMatrixWorld(true);

  // Independent world-matrix checks: neutral, front steer, return to neutral, wheel spin, suspension spring.
  const bodyToGaugeRef = bodyNode.matrixWorld.clone().invert().multiply(gaugeMesh.matrixWorld.clone());

  // 1) Neutral update keeps body, wheels and all 4 hubs exact.
  updatePorschePreviewInstance(detail, { speed: 0, steer: 0, dt: 0, suspensionActive: false });
  detail.root.updateMatrixWorld(true);
  assert.ok(maxMatrixDiff(bodyNode.matrixWorld, ref.bodyWorld) < 1e-6, 'body moved on neutral update');
  assertAllHubsAtRef(detail, ref, 'neutral update');

  // 2) Front steer turns front hubs identically to front wheels around wheel center; rear hubs stay stationary.
  updatePorschePreviewInstance(detail, { speed: 0, steer: 0.8, dt: 0, suspensionActive: false });
  detail.root.updateMatrixWorld(true);
  for (const h of detail.hubs) {
    const w = detail.wheels.find(item => item.name === h.wheelName);
    const pivotWorld = h.pivot.getWorldPosition(new T.Vector3());
    const wheelWorld = w.node.getWorldPosition(new T.Vector3());
    assert.ok(pivotWorld.distanceTo(wheelWorld) < 1e-6, `${h.name} pivot diverged from ${w.name} center`);
    if (h.front) {
      const wheelDelta = w.node.matrixWorld.clone().multiply(ref.wheels[w.name].inv);
      const hubDelta = h.node.matrixWorld.clone().multiply(ref.hubs[h.name].inv);
      assert.ok(maxMatrixDiff(hubDelta, wheelDelta) < 1e-6, `${h.name} steering delta mismatched ${w.name}`);
      const fwdDir = new T.Vector3(0, 0, -1).transformDirection(hubDelta);
      assert.ok(fwdDir.x > 0.25 && Math.abs(fwdDir.y) < 1e-6, `${h.name} front steer axis/sign invalid: ` + fwdDir.toArray());
      assert.ok(maxMatrixDiff(h.node.matrixWorld, ref.hubs[h.name].world) > 1e-3, `${h.name} front hub did not steer`);
    } else {
      assert.ok(maxMatrixDiff(h.node.matrixWorld, ref.hubs[h.name].world) < 1e-6, `${h.name} rear hub must not steer`);
      for (let i = 0; i < h.node.children.length; i++) {
        assert.ok(maxMatrixDiff(h.node.children[i].matrixWorld, ref.hubs[h.name].children[i]) < 1e-6, `${h.name} rear child[${i}] steered`);
      }
    }
  }

  // 3) Returning steer to 0 restores exact neutral world matrices on all hubs.
  updatePorschePreviewInstance(detail, { speed: 0, steer: 0, dt: 0, suspensionActive: false });
  detail.root.updateMatrixWorld(true);
  assertAllHubsAtRef(detail, ref, 'post-steer neutral return');

  // 4) Wheel spin rolls all 4 wheels while keeping ALL 4 hubs and all 16 meshes strictly stationary (no roll).
  const wheelBeforeSpin = detail.wheels.map(w => w.node.quaternion.clone());
  updatePorschePreviewInstance(detail, { speed: 20, steer: 0, dt: 0.05, suspensionActive: false });
  detail.root.updateMatrixWorld(true);
  for (let i = 0; i < detail.wheels.length; i++) {
    assert.ok(detail.wheels[i].node.quaternion.angleTo(wheelBeforeSpin[i]) > 0.1, `${detail.wheels[i].name} did not spin`);
  }
  assertAllHubsAtRef(detail, ref, 'wheel spin');

  // 5) Suspension pitch/roll moves body + cover + gauge together while ALL 4 hubs stay fixed at neutral.
  const beforeDist = gaugeMesh.getWorldPosition(new T.Vector3()).distanceTo(coverMesh.getWorldPosition(new T.Vector3()));
  updatePorschePreviewInstance(detail, { speed: 0, steer: 0, dt: 0.05, brake: true, suspensionActive: true, acceleration: -8, lateralAcceleration: 5 });
  detail.root.updateMatrixWorld(true);
  assert.ok(maxMatrixDiff(bodyNode.matrixWorld, ref.bodyWorld) > 1e-3, 'body did not move under suspension pitch/roll');
  const bodyToGaugeSpring = bodyNode.matrixWorld.clone().invert().multiply(gaugeMesh.matrixWorld.clone());
  assert.ok(maxMatrixDiff(bodyToGaugeSpring, bodyToGaugeRef) < 1e-6, 'gauge relative matrix drifted from body under suspension');
  assertAllHubsAtRef(detail, ref, 'suspension spring');
  const afterDist = gaugeMesh.getWorldPosition(new T.Vector3()).distanceTo(coverMesh.getWorldPosition(new T.Vector3()));
  assert.ok(Math.abs(afterDist - beforeDist) < 1e-6, 'gauge drifted from cover under suspension pitch/roll');

  // Print diagnostic summary of actual V5 screen cover components for root review.
  console.log('  V5 gauge:', JSON.stringify(gInfo));
  console.log('  V5 centerScreenMounted:', meta.instruments.centerScreenMounted, 'reason:', meta.instruments.centerScreenReason);
  console.log('  V5 screenCover components:', JSON.stringify(meta.instruments.centerScreenComponents));
  if (meta.instruments.centerScreen) {
    assert.ok(meta.instruments.centerScreen.center[1] <= CENTER_SCREEN_GATE.maxCenterY);
    assert.ok(meta.instruments.centerScreen.normal[2] >= CENTER_SCREEN_GATE.minNormalZ);
  }

  // Disposal releases every owned texture/material/geometry without touching shared GLB geometry.
  let sharedDisposed = 0;
  coverMesh.geometry.addEventListener('dispose', () => sharedDisposed++);
  const ownedCounts = {
    geo: detail.instruments.ownedGeometries.length,
    mat: detail.instruments.ownedMaterials.length,
    tex: detail.instruments.ownedTextures.length,
  };
  let disposedGeo = 0, disposedMat = 0, disposedTex = 0;
  for (const g of detail.instruments.ownedGeometries) g.addEventListener('dispose', () => disposedGeo++);
  for (const m of detail.instruments.ownedMaterials) m.addEventListener('dispose', () => disposedMat++);
  for (const t of detail.instruments.ownedTextures) t.addEventListener('dispose', () => disposedTex++);
  disposePorschePreviewInstance(detail);
  assert.equal(disposedGeo, ownedCounts.geo);
  assert.equal(disposedMat, ownedCounts.mat);
  assert.equal(disposedTex, ownedCounts.tex);
  assert.equal(sharedDisposed, 0);
  assert.equal(gaugeMesh.parent, null);
});

function makeSyntheticHubAsset({
  rootName = 'porsche_911_turbo_s_root',
  bodyPos = [0, 0, 0],
  bodyRot = [0, 0, 0],
  omitHub = null,
  extraHubChild = null,
  badHubPos = null,
  strayCaliper = false,
  prefixed = false,
  mixedPrefix = false,
} = {}) {
  const scene = new T.Scene();
  const host = new T.Group();
  host.name = rootName;
  scene.add(host);

  const body = new T.Group();
  body.name = 'body';
  body.position.set(...bodyPos);
  body.rotation.set(...bodyRot);
  host.add(body);

  const paintMat = new T.MeshStandardMaterial({ name: 'car_paint', color: '#334455' });
  const calMat = new T.MeshStandardMaterial({ name: 'mat_caliper', color: '#ccaa22' });
  const shell = new T.Mesh(new T.BoxGeometry(1.8, 0.8, 4.4), paintMat);
  shell.name = 'body_shell';
  shell.position.set(0, 0.65, 0);
  body.add(shell);

  if (strayCaliper) {
    const stray = new T.Mesh(new T.BoxGeometry(0.1, 0.1, 0.1), calMat);
    stray.name = 'stray_caliper';
    body.add(stray);
  }

  scene.updateMatrixWorld(true);
  const wheelToHub = {
    wheel_fl: 'hub_fl',
    wheel_fr: 'hub_fr',
    wheel_rl: 'hub_rl',
    wheel_rr: 'hub_rr',
  };
  const partNames = ['backing_brake', 'black_metal', 'caliper', 'plastic_brake'];
  for (const [wheelName, pos] of Object.entries(PORSCHE_PREVIEW_ASSET.wheelPivots)) {
    const w = new T.Group();
    w.name = wheelName;
    w.position.set(...pos);
    const rim = new T.Mesh(new T.BoxGeometry(0.26, 0.68, 0.68), paintMat);
    rim.name = 'rim_' + wheelName;
    w.add(rim);
    host.add(w);

    const hubName = wheelToHub[wheelName];
    if (hubName === omitHub) continue;
    const hub = new T.Group();
    hub.name = hubName;
    const measuredOffset = {wheel_fl:[-0.0342,0.0358,0.1348],wheel_fr:[0.0342,0.0358,0.1348],wheel_rl:[-0.0224,-0.0462,-0.1188],wheel_rr:[0.0224,-0.0462,-0.1188]}[wheelName];
    hub.position.set(...(badHubPos === hubName ? [0, 0, 0] : pos.map((v,i)=>v+measuredOffset[i])));
    host.add(hub);
    scene.updateMatrixWorld(true);
    body.attach(hub);
    for (let i = 0; i < partNames.length; i++) {
      const part = partNames[i];
      const usePrefix = mixedPrefix ? (hubName === 'hub_fl' && i === 0) : prefixed;
      const m = new T.Mesh(new T.BoxGeometry(0.08, 0.12, 0.14), part === 'caliper' ? calMat : paintMat);
      m.name = usePrefix ? `${hubName}_${part}` : part;
      hub.add(m);
    }
    if (extraHubChild === hubName) {
      const extra = new T.Mesh(new T.BoxGeometry(0.05, 0.05, 0.05), paintMat);
      extra.name = 'extra_mesh';
      hub.add(extra);
    }
  }
  scene.updateMatrixWorld(true);
  const box = new T.Box3().setFromObject(scene, true);
  return {
    scene,
    box,
    size: box.getSize(new T.Vector3()),
    triangles: 0,
    meshes: 0,
    assetKey: PORSCHE_PREVIEW_ASSET.key,
  };
}

await test('hub separation fails closed for unexpected/synthetic geometry and preserves transforms with offset body', async () => {
  const failCases = [
    ['wrong-root-name', { rootName: 'other_root' }],
    ['missing-hub', { omitHub: 'hub_rr' }],
    ['extra-hub-child', { extraHubChild: 'hub_fl' }],
    ['misplaced-hub', { badHubPos: 'hub_fl' }],
    ['stray-body-caliper', { strayCaliper: true }],
    ['mixed-prefix-names', { mixedPrefix: true }],
  ];
  for (const [label, opts] of failCases) {
    const asset = makeSyntheticHubAsset(opts);
    const detail = buildPorschePreviewInstance(new T.Group(), asset);
    const host = detail.root.getObjectByName(opts.rootName || 'porsche_911_turbo_s_root');
    const body = host.getObjectByName('body');
    assert.equal(detail.body, null, `${label} must fail closed with detail.body === null`);
    assert.equal(detail.hubs.length, 0, `${label} must not separate any hubs`);
    assert.equal(host.children.length, 5, `${label} must not mutate host children`);
    const hubFl = body.getObjectByName('hub_fl');
    if (hubFl) assert.equal(hubFl.parent, body, `${label} must leave hub_fl untouched on body`);
    disposePorschePreviewInstance(detail);
  }

  for (const [label, opts] of [
    ['bare-names-offset-body', { bodyPos: [0.04, 0.09, -0.06], bodyRot: [0.05, -0.08, 0.03] }],
    ['prefixed-names-offset-body', { prefixed: true, bodyPos: [-0.03, 0.05, 0.04], bodyRot: [-0.02, 0.04, -0.03] }],
  ]) {
    const asset = makeSyntheticHubAsset(opts);
    const ref = captureRefTree(asset);
    const detail = buildPorschePreviewInstance(new T.Group(), asset);
    detail.root.visible = true;
    detail.root.updateMatrixWorld(true);
    const bodyNode = detail.root.getObjectByName('body');

    assert.ok(detail.body && detail.body.group.name === 'coastline-body-suspension', label);
    assert.equal(detail.hubs.length, 4, label);
    assert.equal(maxMatrixDiff(bodyNode.matrixWorld, ref.bodyWorld) < 1e-6, true, `${label}: body neutral drift`);
    assertAllHubsAtRef(detail, ref, `${label} neutral`);

    updatePorschePreviewInstance(detail, { speed: 0, steer: 0.75, dt: 0, suspensionActive: false });
    detail.root.updateMatrixWorld(true);
    for (const h of detail.hubs) {
      const w = detail.wheels.find(item => item.name === h.wheelName);
      if (h.front) {
        const wd = w.node.matrixWorld.clone().multiply(ref.wheels[w.name].inv);
        const hd = h.node.matrixWorld.clone().multiply(ref.hubs[h.name].inv);
        assert.ok(maxMatrixDiff(hd, wd) < 1e-6, `${label}: ${h.name} front steer mismatch`);
      } else {
        assert.ok(maxMatrixDiff(h.node.matrixWorld, ref.hubs[h.name].world) < 1e-6, `${label}: ${h.name} rear moved`);
      }
    }

    updatePorschePreviewInstance(detail, { speed: 18, steer: 0, dt: 0.05, suspensionActive: true, acceleration: -7, lateralAcceleration: 4 });
    detail.root.updateMatrixWorld(true);
    assert.ok(maxMatrixDiff(bodyNode.matrixWorld, ref.bodyWorld) > 1e-3, `${label}: body did not spring`);
    assertAllHubsAtRef(detail, ref, `${label} spin+spring`);
    disposePorschePreviewInstance(detail);
  }
});

await test('live telemetry sync (73.6 km/h, R, N, apex Powertrain gears), capped upload rate, zero allocs and night dimming', async () => {
  const asset = await loadRealPorscheAsset();
  const { factory } = makeMockCanvasFactory();
  const apexDef = CAR_TYPES.find(c => c.id === 'apex');
  const apexCar = createCar('apex', apexDef.color);
  const detail = buildPorschePreviewInstance(apexCar, asset, { canvasFactory: factory });
  detail.root.visible = true;

  const gaugeGeo = detail.instruments.ownedGeometries[0];
  const gaugeMat = detail.instruments.ownedMaterials[0];
  const gaugeTex = detail.instruments.ownedTextures[0];
  const gaugeCanvas = detail.instruments.gauge.dynamicCanvas;
  const pt = new Powertrain(apexDef, 0);

  // Hidden / non-High stays invisible and performs zero canvas uploads.
  const basePaints = detail.instruments.paintCount;
  updatePorschePreviewInstruments(detail, { speed: 20, gear: 3, rpm: 4000, active: false, quality: 'high' });
  assert.equal(detail.instruments.paintCount, basePaints);
  assert.equal(getPorschePreviewPaintedReadout(detail), null);
  assert.equal(detail.instruments.meshes.every(m => !m.visible), true);

  updatePorschePreviewInstruments(detail, { speed: 20, gear: 3, rpm: 4000, active: true, quality: 'low' });
  assert.equal(detail.instruments.paintCount, basePaints);
  assert.equal(detail.instruments.meshes.every(m => !m.visible), true);

  // Entering active High cockpit paints immediately with exact 73.6 -> 74 km/h telemetry.
  const targetMs = 73.6 / 3.6;
  pt.reset(apexDef, targetMs);
  const tx74 = pt.telemetry(targetMs);
  updatePorschePreviewInstruments(detail, {
    speed: targetMs,
    gear: tx74.gear,
    rpm: tx74.rpm,
    redline: tx74.redline,
    shifting: tx74.shifting,
    phase: 0.5,
    dt: 1 / 60,
    active: true,
    quality: 'high',
  });
  const painted74 = getPorschePreviewPaintedReadout(detail);
  assert.ok(painted74);
  assert.equal(painted74.kmh, 74);
  assert.equal(painted74.gear, tx74.gear);
  assert.equal(painted74.rpm, Math.round(tx74.rpm));
  assert.equal(painted74.rpmSource, 'supplied');
  assert.ok(gaugeCanvas.texts.some(t => t.text === '74'), 'gauge must render live 74 km/h');
  assert.ok(gaugeCanvas.texts.some(t => t.text === String(tx74.gear)), 'gauge must render live gear ' + tx74.gear);
  assert.equal(detail.instruments.meshes.every(m => m.visible), true);

  // Unchanged telemetry produces zero extra canvas redraws or texture uploads.
  const paintsAfter74 = detail.instruments.paintCount;
  for (let i = 0; i < 60; i++) {
    updatePorschePreviewInstruments(detail, {
      speed: targetMs,
      gear: tx74.gear,
      rpm: tx74.rpm,
      redline: tx74.redline,
      phase: 0.5,
      dt: 1 / 60,
      active: true,
      quality: 'high',
    });
  }
  assert.equal(detail.instruments.paintCount, paintsAfter74, 'stationary reading must not re-upload');

  // Reverse and neutral readouts match HUD semantics.
  updatePorschePreviewInstruments(detail, { speed: 2.5, gear: 'R', rpm: 1400, dt: 0.1, forceDisplay: true, active: true, quality: 'high' });
  assert.equal(getPorschePreviewPaintedReadout(detail).gear, 'R');
  assert.ok(gaugeCanvas.texts.some(t => t.text === 'R'));
  updatePorschePreviewInstruments(detail, { speed: 0, gear: 'N', rpm: POWERTRAIN_PROFILES.apex.idle, dt: 0.1, forceDisplay: true, active: true, quality: 'high' });
  assert.equal(getPorschePreviewPaintedReadout(detail).gear, 'N');
  assert.equal(getPorschePreviewPaintedReadout(detail).kmh, 0);

  // 2 seconds of accelerating 60 fps ticks: upload rate capped <= 15/s, zero object reallocations.
  pt.reset(apexDef, 0);
  let v = 0;
  const startPaints = detail.instruments.paintCount;
  const gearsSeen = new Set();
  for (let f = 0; f < 120; f++) {
    const gas = pt.beginStep(apexDef, v, 1, 0, 1 / 60);
    v = stepSpeed(apexDef, v, gas, 0, 1 / 60);
    const tx = pt.telemetry(v);
    updatePorschePreviewInstruments(detail, {
      speed: v,
      gear: tx.gear,
      rpm: tx.rpm,
      redline: tx.redline,
      shifting: tx.shifting,
      phase: 0.5,
      dt: 1 / 60,
      active: true,
      quality: 'high',
    });
    gearsSeen.add(getPorschePreviewPaintedReadout(detail).gear);
  }
  const uploads2s = detail.instruments.paintCount - startPaints;
  assert.ok(uploads2s > 0 && uploads2s <= 30, '2s upload cap exceeded or idle: ' + uploads2s);
  assert.ok(gearsSeen.size >= 2, 'expected real gear progression during acceleration, got ' + [...gearsSeen]);
  assert.equal(detail.instruments.ownedGeometries[0], gaugeGeo, 'no geometry reallocation');
  assert.equal(detail.instruments.ownedMaterials[0], gaugeMat, 'no material reallocation');
  assert.equal(detail.instruments.ownedTextures[0], gaugeTex, 'no texture reallocation');

  // Night backlight adaptation smoothly dims material without redrawing canvas.
  const dayGain = gaugeMat.color.r;
  const paintsBeforeNight = detail.instruments.paintCount;
  for (let i = 0; i < 60; i++) {
    updatePorschePreviewInstruments(detail, {
      speed: v,
      gear: pt.telemetry(v).gear,
      rpm: pt.telemetry(v).rpm,
      phase: 0.93,
      atmosphereNight: 1,
      dt: 1 / 60,
      active: true,
      quality: 'high',
    });
  }
  assert.ok(gaugeMat.color.r < dayGain - 0.1, 'night mode must dim backlight gently');
  assert.equal(detail.instruments.paintCount, paintsBeforeNight, 'backlight change must not trigger canvas redraw');

  disposePorschePreviewInstance(detail);
  assert.equal(getPorschePaintedReadout(detail.instruments), null);
});

await test('gating, fallback preservation and untouched global budgets', async () => {
  assert.equal(canUsePorschePreview({ optIn: false, id: 'apex', quality: 'high', heroQuality: 'high' }), false);
  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'low', heroQuality: 'low' }), false);
  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'high', heroQuality: 'high', mobile: true }), false);
  assert.equal(canUsePorschePreview({ optIn: true, id: 'gt', quality: 'high', heroQuality: 'high' }), false);

  // Adaptive HUD keeps fallback speed visible when physicalInstruments is false.
  const hudFallback = resolveHudPresentation({ mode: 'adaptive', cameraMode: 'cockpit', physicalInstruments: false });
  assert.equal(hudFallback.showSpeed, true);

  // Existing realcars APPROVED_BUDGET must remain untouched.
  const realcarsSrc = readFileSync(path.join(home, 'docs', 'realcars.js'), 'utf8');
  assert.ok(realcarsSrc.includes('const APPROVED_BUDGET = Object.freeze({maxBytes: 1800000, maxTriangles: 45000, maxMeshes: 25});'));

  // Zero external network/font references inside porsche-instruments.js.
  const instSrc = readFileSync(path.join(home, 'docs', 'porsche-instruments.js'), 'utf8');
  assert.ok(!/https?:\/\//i.test(instSrc), 'no external URLs allowed in porsche-instruments.js');
  assert.ok(!/\bfetch\s*\(/i.test(instSrc), 'no network fetches allowed in porsche-instruments.js');
});

console.log(passed + ' focused Porsche instruments tests passed (deterministic Node; real browser GPU visual verification still required).');
