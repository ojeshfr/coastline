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
import { roadX, roadSlope, roadMetric } from './docs/road.js';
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
  VERIFIED_CENTER_SCREEN_EXCEPTION,
  SIDE_CLUSTER_GATE,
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

function buildPlanarTriFanMesh({ center, normal, hw, hh, triCount, name = 'body_screen_cover', matName = 'mat_cab_screen_cover', thickness = 0 }) {
  const n = new T.Vector3(...normal).normalize();
  const ref = Math.abs(n.y) > 0.96 ? new T.Vector3(1, 0, 0) : new T.Vector3(0, 1, 0);
  const right = new T.Vector3().crossVectors(ref, n).normalize();
  const up = new T.Vector3().crossVectors(n, right).normalize();
  const c = new T.Vector3(...center);

  // Distribute perimeter points across all 4 rectangle edges so exact corners
  // (±hw, ±hh) are present and the closed fan produces exactly `triCount` tris.
  const perim = [];
  const segBottom = Math.max(1, Math.floor(triCount / 4));
  const segRight = Math.max(1, Math.floor((triCount - segBottom) / 3));
  const segTop = Math.max(1, Math.floor((triCount - segBottom - segRight) / 2));
  const segLeft = Math.max(1, triCount - segBottom - segRight - segTop);
  for (let i = 0; i < segBottom; i++) perim.push([-hw + (2 * hw * i) / segBottom, -hh]);
  for (let i = 0; i < segRight; i++) perim.push([hw, -hh + (2 * hh * i) / segRight]);
  for (let i = 0; i < segTop; i++) perim.push([hw - (2 * hw * i) / segTop, hh]);
  for (let i = 0; i < segLeft; i++) perim.push([-hw, hh - (2 * hh * i) / segLeft]);

  const toWorld = (u, v, d) => c.clone().addScaledVector(right, u).addScaledVector(up, v).addScaledVector(n, d);
  const coords = [];
  for (let i = 0; i < perim.length; i++) {
    const a = perim[i];
    const b = perim[(i + 1) % perim.length];
    const p0 = toWorld(0, 0, i % 2 === 0 ? thickness * 0.5 : -thickness * 0.5);
    const p1 = toWorld(a[0], a[1], 0);
    const p2 = toWorld(b[0], b[1], 0);
    coords.push(p0.x, p0.y, p0.z, p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
  }
  const geom = new T.BufferGeometry();
  geom.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
  const mesh = new T.Mesh(geom, new T.MeshStandardMaterial({ name: matName }));
  mesh.name = name;
  return mesh;
}

await test('narrow verified center exception and side cluster gates stay fail-closed', async () => {
  assert.equal(CENTER_SCREEN_GATE.maxAspect, 2.9, 'base CENTER_SCREEN_GATE must not be loosened');
  assert.ok(VERIFIED_CENTER_SCREEN_EXCEPTION.minAspect === 2.9 && VERIFIED_CENTER_SCREEN_EXCEPTION.maxAspect <= 3.15);

  const eye = new T.Vector3(-0.3399, 1.0505, 0.2775);
  const buildRig = (mesh, useSuspensionHost = true) => {
    const model = new T.Group();
    let bodyGroup = null;
    if (useSuspensionHost) {
      bodyGroup = new T.Group();
      bodyGroup.name = 'coastline-body-suspension';
      bodyGroup.position.set(0, 0.513, 0);
      model.add(bodyGroup);
      bodyGroup.add(mesh);
    } else {
      model.add(mesh);
    }
    model.updateMatrixWorld(true);
    const { factory } = makeMockCanvasFactory();
    const state = buildPorscheInstruments(model, {
      bodyGroup,
      eyeLocalInModel: eye,
      vehicleCenterInModel: new T.Vector3(0, 0, 0),
      canvasFactory: factory,
    });
    return state;
  };

  // 1) Wrong triangle count at exact wide center slot is rejected.
  {
    const s = buildRig(buildPlanarTriFanMesh({
      center: [0.0477, 0.2952, -0.4305],
      normal: [0.0106, 0.0517, 0.9986],
      hw: 0.1698, hh: 0.05575, triCount: 6, thickness: 0.008,
    }));
    assert.equal(s.centerScreenMounted, false);
    assert.equal(s.components[0].reason, 'aspect-out-of-range');
    disposePorscheInstruments(s);
  }

  // 2) Shifted center (outside narrow tolerance) with 9 tris and aspect 3.04 is rejected.
  {
    const s = buildRig(buildPlanarTriFanMesh({
      center: [0.1477, 0.2952, -0.4305],
      normal: [0.0106, 0.0517, 0.9986],
      hw: 0.1698, hh: 0.05575, triCount: 9, thickness: 0.008,
    }));
    assert.equal(s.centerScreenMounted, false);
    assert.equal(s.components[0].reason, 'aspect-out-of-range');
    disposePorscheInstruments(s);
  }

  // 3) Too thick (non-planar 0.025 m) at verified wide center slot is rejected.
  {
    const s = buildRig(buildPlanarTriFanMesh({
      center: [0.0477, 0.2952, -0.4305],
      normal: [0.0106, 0.0517, 0.9986],
      hw: 0.1698, hh: 0.05575, triCount: 9, thickness: 0.025,
    }));
    assert.equal(s.centerScreenMounted, false);
    assert.equal(s.components[0].reason, 'aspect-out-of-range');
    disposePorscheInstruments(s);
  }

  // 4) Verified shape without coastline-body-suspension host fails closed.
  {
    const s = buildRig(buildPlanarTriFanMesh({
      center: [0.0477, 0.8082, -0.4305],
      normal: [0.0106, 0.0517, 0.9986],
      hw: 0.1698, hh: 0.05575, triCount: 9, thickness: 0.008,
    }), false);
    assert.equal(s.centerScreenMounted, false);
    assert.equal(s.components[0].reason, 'aspect-out-of-range');
    disposePorscheInstruments(s);
  }

  // 5) Opposite-angled 35-tri panel at left cluster slot fails angle check.
  {
    const s = buildRig(buildPlanarTriFanMesh({
      center: SIDE_CLUSTER_GATE.left.center,
      normal: SIDE_CLUSTER_GATE.right.normal,
      hw: 0.094, hh: 0.060, triCount: 35, thickness: 0,
    }));
    assert.equal(s.leftClusterMounted, false);
    assert.equal(s.rightClusterMounted, false);
    assert.equal(s.sideClusterComponents[0].reason, 'angle-mismatch');
    disposePorscheInstruments(s);
  }

  // 6) Overhead panel (id3-like) is strictly rejected by both center and side gates.
  {
    const s = buildRig(buildPlanarTriFanMesh({
      center: [0.0, 0.62, -0.25],
      normal: [0, 0.2, 0.98],
      hw: 0.12, hh: 0.04, triCount: 9, thickness: 0.002,
    }));
    assert.equal(s.centerScreenMounted, false);
    assert.equal(s.leftClusterMounted, false);
    assert.equal(s.rightClusterMounted, false);
    assert.equal(s.components[0].reason, 'overhead-or-eye-level');
    assert.equal(s.sideClusterComponents[0].reason, 'overhead-or-eye-level');
    disposePorscheInstruments(s);
  }
});

await test('actual V5 GLB: full 4-display cockpit mounts cleanly on verified covers with zero clipping and overhead id3 rejected', async () => {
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
  assert.equal(meta.instruments.centerScreenMounted, true, 'verified V5 center screen id2 must mount: ' + JSON.stringify(meta.instruments.centerScreenComponents));
  assert.equal(meta.instruments.leftClusterMounted, true, 'verified V5 left cluster id1 must mount: ' + JSON.stringify(meta.instruments.sideClusterComponents));
  assert.equal(meta.instruments.rightClusterMounted, true, 'verified V5 right cluster id0 must mount: ' + JSON.stringify(meta.instruments.sideClusterComponents));
  assert.equal(meta.instruments.sideClustersMounted, true);
  assert.equal(meta.instruments.newDynamicCanvasCount, 3, 'must create exactly 3 new dynamic canvases (max 3)');
  assert.equal(detail.instruments.meshes.length, 4, 'must mount only round tach + center + left + right (no overhead id3)');
  assert.equal(meta.instruments.centerScreen.gateReason, 'accepted-verified-wide');
  assert.equal(meta.instruments.leftCluster.gateReason, 'accepted-side-left');
  assert.equal(meta.instruments.rightCluster.gateReason, 'accepted-side-right');
  assert.ok(meta.instruments.leftCluster.normal[0] > 0.25 && meta.instruments.leftCluster.normal[2] > 0.85, 'left cluster must angle toward driver (+X/+Z)');
  assert.ok(meta.instruments.rightCluster.normal[0] < -0.25 && meta.instruments.rightCluster.normal[2] > 0.85, 'right cluster must angle toward driver (-X/+Z)');
  assert.ok(created.length === 8, 'expected 4 static + 4 dynamic canvases total, got ' + created.length);

  // Confirm overhead id3 component is never accepted by either gate.
  const id3Center = meta.instruments.centerScreenComponents.find(c => c.id === 3);
  const id3Side = meta.instruments.sideClusterComponents.find(c => c.id === 3);
  if (id3Center) assert.equal(id3Center.ok, false, 'overhead id3 must be rejected by center gate');
  if (id3Side) assert.equal(id3Side.ok, false, 'overhead id3 must be rejected by side gate');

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

  // Confirm each screen-cover display (center id2, left id1, right id0) respects
  // real depth occlusion, exact projected plane bounds, UVs in [0,1], and clears
  // every vertex of its own connected component with zero clipping.
  const screenCoverMesh = detail.root.getObjectByName('body_screen_cover');
  assert.ok(screenCoverMesh, 'body_screen_cover must exist on V5 GLB');
  const [spX, spY, spZ] = PORSCHE_PREVIEW_ASSET.steeringPivot;
  const [oeX, oeY, oeZ] = PORSCHE_PREVIEW_ASSET.cockpitEyeOffset;
  const eyeInBodyHost = new T.Vector3(spX + oeX, spY + oeY, spZ + oeZ);
  modelHost.parent.localToWorld(eyeInBodyHost);
  detail.body.group.worldToLocal(eyeInBodyHost);
  const bodyToHostInv = detail.body.group.matrixWorld.clone().invert();
  const v5ScreenComps = extractConnectedComponents(screenCoverMesh, bodyToHostInv, eyeInBodyHost);

  const extraPanels = [
    ['porsche-instrument-center-screen', meta.instruments.centerScreen],
    ['porsche-instrument-left-cluster', meta.instruments.leftCluster],
    ['porsche-instrument-right-cluster', meta.instruments.rightCluster],
  ];
  const extraMeshes = [];
  for (const [meshName, info] of extraPanels) {
    const panelMesh = detail.root.getObjectByName(meshName);
    assert.ok(panelMesh, 'missing mounted display ' + meshName);
    assert.equal(isDescendantOf(detail.body.group, panelMesh), true, meshName + ' must attach to suspension rig');
    assert.equal(panelMesh.material.depthTest, true, meshName + ' must obey real depth occlusion');
    assert.equal(panelMesh.material.depthWrite, true, meshName + ' must write depth');
    assert.equal(panelMesh.material.side, T.FrontSide, meshName + ' must render FrontSide only');

    // Local projected plane geometry invariants: z === 0, UV in [0, 1].
    const pPos = panelMesh.geometry.attributes.position;
    const pUv = panelMesh.geometry.attributes.uv;
    assert.ok(pPos && pPos.count >= 3 && pPos.count % 3 === 0, meshName + ' invalid projected geometry');
    assert.ok(pUv && pUv.count === pPos.count, meshName + ' invalid UVs');
    for (let i = 0; i < pPos.count; i++) {
      assert.ok(Math.abs(pPos.getZ(i)) < 1e-6, meshName + ' local vertex not planar');
      const u = pUv.getX(i), vv = pUv.getY(i);
      assert.ok(u >= -1e-6 && u <= 1 + 1e-6 && vv >= -1e-6 && vv <= 1 + 1e-6, meshName + ' UV out of [0,1]');
    }

    // Zero clipping against every vertex of its matched physical component.
    const comp = v5ScreenComps.find(c => c.id === info.componentId);
    assert.ok(comp && comp.points.length >= 3, 'matched component missing for ' + meshName);
    const panelWorldPos = panelMesh.getWorldPosition(new T.Vector3());
    const panelWorldQ = panelMesh.getWorldQuaternion(new T.Quaternion());
    const panelNormalWorld = new T.Vector3(0, 0, 1).applyQuaternion(panelWorldQ).normalize();
    let panelMinGap = Infinity;
    for (const pt of comp.points) {
      const wp = pt.clone().applyMatrix4(detail.body.group.matrixWorld);
      const signedFront = -wp.sub(panelWorldPos).dot(panelNormalWorld);
      if (signedFront < panelMinGap) panelMinGap = signedFront;
    }
    assert.ok(panelMinGap > 0.0005, `${meshName} clipped its cover component, minGap=${panelMinGap}`);
    extraMeshes.push([meshName, panelMesh]);
  }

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
  const bodyToPanelsRef = extraMeshes.map(([n, m]) => [n, m, bodyNode.matrixWorld.clone().invert().multiply(m.matrixWorld.clone())]);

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
  for (const [n, m, refMat] of bodyToPanelsRef) {
    const curMat = bodyNode.matrixWorld.clone().invert().multiply(m.matrixWorld.clone());
    assert.ok(maxMatrixDiff(curMat, refMat) < 1e-6, n + ' relative matrix drifted from body under suspension');
  }
  assertAllHubsAtRef(detail, ref, 'suspension spring');
  const afterDist = gaugeMesh.getWorldPosition(new T.Vector3()).distanceTo(coverMesh.getWorldPosition(new T.Vector3()));
  assert.ok(Math.abs(afterDist - beforeDist) < 1e-6, 'gauge drifted from cover under suspension pitch/roll');

  // Print diagnostic summary of actual V5 screen cover components for root review.
  console.log('  V5 gauge:', JSON.stringify(gInfo));
  console.log('  V5 centerScreen:', JSON.stringify(meta.instruments.centerScreen));
  console.log('  V5 leftCluster:', JSON.stringify(meta.instruments.leftCluster));
  console.log('  V5 rightCluster:', JSON.stringify(meta.instruments.rightCluster));
  console.log('  V5 centerScreenComponents:', JSON.stringify(meta.instruments.centerScreenComponents));
  console.log('  V5 sideClusterComponents:', JSON.stringify(meta.instruments.sideClusterComponents));
  assert.ok(meta.instruments.centerScreen.center[1] <= CENTER_SCREEN_GATE.maxCenterY);
  assert.ok(meta.instruments.centerScreen.normal[2] >= CENTER_SCREEN_GATE.minNormalZ);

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
  for (const [, m] of extraMeshes) assert.equal(m.parent, null);
  assert.equal(detail.instruments.screen.staticCanvas, null);
  assert.equal(detail.instruments.screen.dynamicCanvas, null);
  assert.equal(detail.instruments.leftCluster.staticCanvas, null);
  assert.equal(detail.instruments.leftCluster.dynamicCanvas, null);
  assert.equal(detail.instruments.rightCluster.staticCanvas, null);
  assert.equal(detail.instruments.rightCluster.dynamicCanvas, null);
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

await test('live telemetry sync across all 4 displays, no fake data, capped upload rate, zero allocs and night dimming', async () => {
  const asset = await loadRealPorscheAsset();
  const { factory, created } = makeMockCanvasFactory();
  const apexDef = CAR_TYPES.find(c => c.id === 'apex');
  const apexCar = createCar('apex', apexDef.color);
  const detail = buildPorschePreviewInstance(apexCar, asset, { canvasFactory: factory });
  detail.root.visible = true;

  const ownedGeoSnap = [...detail.instruments.ownedGeometries];
  const ownedMatSnap = [...detail.instruments.ownedMaterials];
  const ownedTexSnap = [...detail.instruments.ownedTextures];
  const gaugeCanvas = detail.instruments.gauge.dynamicCanvas;
  const centerCanvas = detail.instruments.screen.dynamicCanvas;
  const leftCanvas = detail.instruments.leftCluster.dynamicCanvas;
  const rightCanvas = detail.instruments.rightCluster.dynamicCanvas;
  const pt = new Powertrain(apexDef, 0);

  // Hidden / non-High stays invisible and performs zero canvas uploads on any panel.
  const basePaints = detail.instruments.paintCount;
  const baseScreenPaints = detail.instruments.screenPaintCount;
  const baseLeftPaints = detail.instruments.leftClusterPaintCount;
  const baseRightPaints = detail.instruments.rightClusterPaintCount;
  updatePorschePreviewInstruments(detail, { speed: 20, gear: 3, rpm: 4000, active: false, quality: 'high' });
  assert.equal(detail.instruments.paintCount, basePaints);
  assert.equal(detail.instruments.screenPaintCount, baseScreenPaints);
  assert.equal(detail.instruments.leftClusterPaintCount, baseLeftPaints);
  assert.equal(detail.instruments.rightClusterPaintCount, baseRightPaints);
  assert.equal(getPorschePreviewPaintedReadout(detail), null);
  assert.equal(detail.instruments.meshes.every(m => !m.visible), true);

  updatePorschePreviewInstruments(detail, { speed: 20, gear: 3, rpm: 4000, active: true, quality: 'low' });
  assert.equal(detail.instruments.paintCount, basePaints);
  assert.equal(detail.instruments.screenPaintCount, baseScreenPaints);
  assert.equal(detail.instruments.leftClusterPaintCount, baseLeftPaints);
  assert.equal(detail.instruments.rightClusterPaintCount, baseRightPaints);
  assert.equal(detail.instruments.meshes.every(m => !m.visible), true);

  // Entering active High cockpit without route coordinates shows honest
  // unavailable state on the center screen (never a synthetic route).
  const targetMs = 73.6 / 3.6;
  pt.reset(apexDef, targetMs);
  const tx74 = pt.telemetry(targetMs);
  updatePorschePreviewInstruments(detail, {
    speed: targetMs,
    gear: tx74.gear,
    rpm: tx74.rpm,
    redline: tx74.redline,
    shifting: tx74.shifting,
    throttle: 0.65,
    distance: 1420,
    driveMode: 'freeroam',
    weatherLabel: 'Clear',
    phase: 0.5,
    dt: 1 / 60,
    active: true,
    quality: 'high',
  });
  assert.ok(centerCanvas.texts.some(t => t.text === 'NAVIGATION UNAVAILABLE'), 'missing coords must show navigation unavailable');
  assert.ok(centerCanvas.texts.some(t => t.text === 'AWAITING POSITION'));
  assert.equal(detail.instruments.navModel, null, 'missing coords must not synthesize a route');

  // Supplying real coordinates switches the center display to the live route map
  // alongside compact speed/gear/trip readout.
  const testZ = 0;
  const testX = roadX(testZ) + 5.25;
  const testHeading = Math.atan(roadSlope(testZ));
  updatePorschePreviewInstruments(detail, {
    speed: targetMs,
    gear: tx74.gear,
    rpm: tx74.rpm,
    redline: tx74.redline,
    shifting: tx74.shifting,
    throttle: 0.65,
    distance: 1420,
    driveMode: 'freeroam',
    weatherLabel: 'Clear',
    x: testX,
    z: testZ,
    heading: testHeading,
    freeRoam: true,
    reversing: false,
    roadX,
    roadMetric,
    phase: 0.5,
    dt: 1 / 60,
    forceDisplay: true,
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
  assert.ok(centerCanvas.texts.some(t => t.text === '74'), 'center companion strip must render live 74 km/h');
  assert.ok(centerCanvas.texts.some(t => t.text === String(tx74.gear)), 'center companion strip must render live gear');
  assert.ok(centerCanvas.texts.some(t => t.text === '100 m'), 'center nav map must render real scale mark');
  assert.ok(!centerCanvas.texts.some(t => t.text === 'NAVIGATION UNAVAILABLE'), 'valid coords must render live map');
  assert.ok(centerCanvas.texts.some(t => t.text === 'FREE ROAM'), 'center must render real drive mode');
  assert.ok(centerCanvas.texts.some(t => t.text === 'CLEAR'), 'center must render real weather label');
  assert.ok(centerCanvas.texts.some(t => t.text === '1.42 KM'), 'center must render real trip km');
  assert.ok(leftCanvas.texts.some(t => t.text === '74'), 'left cluster must render live 74 km/h');
  assert.ok(leftCanvas.texts.some(t => t.text === '65%'), 'left cluster must render real throttle %');
  assert.ok(rightCanvas.texts.some(t => t.text === String(Math.round(tx74.rpm))), 'right cluster must render live RPM');
  assert.ok(rightCanvas.texts.some(t => t.text === String(tx74.gear)), 'right cluster must render live gear');
  assert.ok(rightCanvas.texts.some(t => t.text === 'FREE ROAM'), 'right cluster must render real drive mode');
  assert.ok(rightCanvas.texts.some(t => t.text === '1.42 KM'), 'right cluster must render real trip km');
  assert.equal(detail.instruments.meshes.every(m => m.visible), true);

  // Confirm zero fake fuel/temp/GPS/ETA/street/POI telemetry anywhere on any painted canvas.
  const forbiddenRe = /\b(FUEL|OIL|TEMP|COOLANT|PSI|TPMS|BOOST|GPS|ETA|CLOCK|LAP|VOLT|BATT|STREET|AVE|BLVD|HWY|POI)\b/i;
  for (const c of created) {
    for (const item of c.texts) {
      assert.ok(!forbiddenRe.test(item.text), 'forbidden fake telemetry label rendered: ' + item.text);
    }
  }

  // Unchanged telemetry and coordinates produce zero extra canvas redraws or texture uploads across all 4 panels.
  const paintsAfter74 = detail.instruments.paintCount;
  const screenAfter74 = detail.instruments.screenPaintCount;
  const leftAfter74 = detail.instruments.leftClusterPaintCount;
  const rightAfter74 = detail.instruments.rightClusterPaintCount;
  for (let i = 0; i < 60; i++) {
    updatePorschePreviewInstruments(detail, {
      speed: targetMs,
      gear: tx74.gear,
      rpm: tx74.rpm,
      redline: tx74.redline,
      throttle: 0.65,
      distance: 1420,
      driveMode: 'freeroam',
      weatherLabel: 'Clear',
      x: testX,
      z: testZ,
      heading: testHeading,
      freeRoam: true,
      reversing: false,
      roadX,
      roadMetric,
      phase: 0.5,
      dt: 1 / 60,
      active: true,
      quality: 'high',
    });
  }
  assert.equal(detail.instruments.paintCount, paintsAfter74, 'stationary gauge must not re-upload');
  assert.equal(detail.instruments.screenPaintCount, screenAfter74, 'stationary center screen must not re-upload');
  assert.equal(detail.instruments.leftClusterPaintCount, leftAfter74, 'stationary left cluster must not re-upload');
  assert.equal(detail.instruments.rightClusterPaintCount, rightAfter74, 'stationary right cluster must not re-upload');

  // Reverse and neutral readouts match HUD semantics.
  updatePorschePreviewInstruments(detail, {
    speed: 2.5, gear: 'R', rpm: 1400,
    x: testX, z: testZ, heading: testHeading, freeRoam: true, reversing: true, roadX, roadMetric,
    dt: 0.1, forceDisplay: true, active: true, quality: 'high',
  });
  assert.equal(getPorschePreviewPaintedReadout(detail).gear, 'R');
  assert.ok(gaugeCanvas.texts.some(t => t.text === 'R'));
  assert.ok(centerCanvas.texts.some(t => t.text === 'R'));
  assert.ok(centerCanvas.texts.some(t => t.text === 'REV'));
  assert.ok(rightCanvas.texts.some(t => t.text === 'R'));
  updatePorschePreviewInstruments(detail, {
    speed: 0, gear: 'N', rpm: POWERTRAIN_PROFILES.apex.idle,
    x: testX, z: testZ, heading: testHeading, freeRoam: true, reversing: false, roadX, roadMetric,
    dt: 0.1, forceDisplay: true, active: true, quality: 'high',
  });
  assert.equal(getPorschePreviewPaintedReadout(detail).gear, 'N');
  assert.equal(getPorschePreviewPaintedReadout(detail).kmh, 0);

  // 2 seconds of accelerating 60 fps ticks: upload rate capped <= 15/s per panel, zero reallocations.
  pt.reset(apexDef, 0);
  let v = 0;
  let dist = 0;
  let simZ = 0;
  let lastGas = 1;
  const startPaints = detail.instruments.paintCount;
  const startScreenPaints = detail.instruments.screenPaintCount;
  const startLeftPaints = detail.instruments.leftClusterPaintCount;
  const startRightPaints = detail.instruments.rightClusterPaintCount;
  const gearsSeen = new Set();
  for (let f = 0; f < 120; f++) {
    const gas = pt.beginStep(apexDef, v, 1, 0, 1 / 60);
    lastGas = gas;
    v = stepSpeed(apexDef, v, gas, 0, 1 / 60);
    dist += v / 60;
    simZ -= (v / 60) / roadMetric(simZ);
    const tx = pt.telemetry(v);
    updatePorschePreviewInstruments(detail, {
      speed: v,
      gear: tx.gear,
      rpm: tx.rpm,
      redline: tx.redline,
      shifting: tx.shifting,
      throttle: gas,
      distance: dist,
      driveMode: 'freeroam',
      weatherLabel: 'Clear',
      x: roadX(simZ) + 5.25,
      z: simZ,
      heading: Math.atan(roadSlope(simZ)),
      freeRoam: true,
      reversing: false,
      roadX,
      roadMetric,
      phase: 0.5,
      dt: 1 / 60,
      active: true,
      quality: 'high',
    });
    gearsSeen.add(getPorschePreviewPaintedReadout(detail).gear);
  }
  const uploads2s = detail.instruments.paintCount - startPaints;
  const screenUploads2s = detail.instruments.screenPaintCount - startScreenPaints;
  const leftUploads2s = detail.instruments.leftClusterPaintCount - startLeftPaints;
  const rightUploads2s = detail.instruments.rightClusterPaintCount - startRightPaints;
  assert.ok(uploads2s > 0 && uploads2s <= 30, '2s gauge upload cap exceeded or idle: ' + uploads2s);
  assert.ok(screenUploads2s > 0 && screenUploads2s <= 30, '2s center screen upload cap exceeded or idle: ' + screenUploads2s);
  assert.ok(leftUploads2s > 0 && leftUploads2s <= 30, '2s left cluster upload cap exceeded or idle: ' + leftUploads2s);
  assert.ok(rightUploads2s > 0 && rightUploads2s <= 30, '2s right cluster upload cap exceeded or idle: ' + rightUploads2s);
  assert.ok(gearsSeen.size >= 2, 'expected real gear progression during acceleration, got ' + [...gearsSeen]);
  for (let i = 0; i < ownedGeoSnap.length; i++) {
    assert.equal(detail.instruments.ownedGeometries[i], ownedGeoSnap[i], 'no geometry reallocation');
    assert.equal(detail.instruments.ownedMaterials[i], ownedMatSnap[i], 'no material reallocation');
    assert.equal(detail.instruments.ownedTextures[i], ownedTexSnap[i], 'no texture reallocation');
  }

  // Night backlight adaptation smoothly dims ALL 4 materials without redrawing any canvas.
  // First settle identical telemetry once so the final frame's stamps are all up to date.
  const finalTx = pt.telemetry(v);
  const finalX = roadX(simZ) + 5.25;
  const finalHeading = Math.atan(roadSlope(simZ));
  updatePorschePreviewInstruments(detail, {
    speed: v,
    gear: finalTx.gear,
    rpm: finalTx.rpm,
    redline: finalTx.redline,
    shifting: finalTx.shifting,
    throttle: lastGas,
    distance: dist,
    driveMode: 'freeroam',
    weatherLabel: 'Clear',
    x: finalX,
    z: simZ,
    heading: finalHeading,
    freeRoam: true,
    reversing: false,
    roadX,
    roadMetric,
    phase: 0.5,
    dt: 1 / 60,
    forceDisplay: true,
    active: true,
    quality: 'high',
  });
  const dayGains = ownedMatSnap.map(m => m.color.r);
  const paintsBeforeNight = detail.instruments.paintCount;
  const screenBeforeNight = detail.instruments.screenPaintCount;
  const leftBeforeNight = detail.instruments.leftClusterPaintCount;
  const rightBeforeNight = detail.instruments.rightClusterPaintCount;
  for (let i = 0; i < 60; i++) {
    updatePorschePreviewInstruments(detail, {
      speed: v,
      gear: finalTx.gear,
      rpm: finalTx.rpm,
      redline: finalTx.redline,
      shifting: finalTx.shifting,
      throttle: lastGas,
      distance: dist,
      driveMode: 'freeroam',
      weatherLabel: 'Clear',
      x: finalX,
      z: simZ,
      heading: finalHeading,
      freeRoam: true,
      reversing: false,
      roadX,
      roadMetric,
      phase: 0.93,
      atmosphereNight: 1,
      dt: 1 / 60,
      active: true,
      quality: 'high',
    });
  }
  for (let i = 0; i < ownedMatSnap.length; i++) {
    assert.ok(ownedMatSnap[i].color.r < dayGains[i] - 0.1, `night mode must dim material[${i}] backlight gently`);
  }
  assert.equal(detail.instruments.paintCount, paintsBeforeNight, 'backlight change must not redraw gauge');
  assert.equal(detail.instruments.screenPaintCount, screenBeforeNight, 'backlight change must not redraw center screen');
  assert.equal(detail.instruments.leftClusterPaintCount, leftBeforeNight, 'backlight change must not redraw left cluster');
  assert.equal(detail.instruments.rightClusterPaintCount, rightBeforeNight, 'backlight change must not redraw right cluster');

  disposePorschePreviewInstance(detail);
  assert.equal(getPorschePaintedReadout(detail.instruments), null);
});

await test('independent 911 desktop physical gauge preserves actual eighth gear and 10k tach scale', async () => {
  const asset=await loadRealPorscheAsset(),{factory}=makeMockCanvasFactory();
  const model=CAR_TYPES.find(c=>c.id==='porsche'),car=createCar(model.id,model.color);
  const detail=buildPorschePreviewInstance(car,asset,{canvasFactory:factory});detail.root.visible=true;
  const readout=updatePorschePreviewInstruments(detail,{speed:70,gear:8,rpm:6400,redline:7600,forceDisplay:true,active:true,quality:'high'});
  assert.equal(readout.gear,8);assert.equal(readout.rpm,6400);assert.equal(readout.rpmFraction,.64);assert.equal(readout.kmh,252);
  const painted=getPorschePreviewPaintedReadout(detail);assert.equal(painted.gear,8);assert.equal(painted.rpmFraction,.64);
  for(const panel of [detail.instruments.gauge,detail.instruments.screen,detail.instruments.rightCluster])assert.ok(panel.dynamicCanvas.texts.some(t=>t.text==='8'),'actual panel must paint gear 8');
  const high=updatePorschePreviewInstruments(detail,{speed:80,gear:8,rpm:7600,redline:7600,forceDisplay:true,active:true,quality:'high'});assert.equal(high.rpmFraction,.76);assert.equal(getPorschePreviewPaintedReadout(detail).gear,8);
  disposePorschePreviewInstance(detail);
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

  // Zero external network/font references inside porsche-instruments.js and porsche-nav-map.js.
  const instSrc = readFileSync(path.join(home, 'docs', 'porsche-instruments.js'), 'utf8');
  assert.ok(!/https?:\/\//i.test(instSrc), 'no external URLs allowed in porsche-instruments.js');
  assert.ok(!/\bfetch\s*\(/i.test(instSrc), 'no network fetches allowed in porsche-instruments.js');
  const navSrc = readFileSync(path.join(home, 'docs', 'porsche-nav-map.js'), 'utf8');
  assert.ok(!/https?:\/\//i.test(navSrc), 'no external URLs allowed in porsche-nav-map.js');
  assert.ok(!/\bfetch\s*\(/i.test(navSrc), 'no network fetches allowed in porsche-nav-map.js');
});

console.log(passed + ' focused Porsche instruments tests passed (deterministic Node; real browser GPU visual verification still required).');
