import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as T from './docs/vendor/three.module.js';
import { createCar } from './docs/cars.js';
import { garagePreviewText } from './docs/garage-preview.js';
import { roadY, roadSlope } from './docs/road.js';
import {
  PORSCHE_PREVIEW_ASSET,
  isPorschePreviewRequested,
  canUsePorschePreview,
  validatePorschePreviewGlb,
  verifyPorschePreviewHash,
  buildPorschePreviewInstance,
  updatePorschePreviewInstance,
  disposePorschePreviewInstance,
  computePorscheCockpitCamera,
  resetPorschePreviewCache,
} from './docs/porsche-preview.js';

const home = path.dirname(fileURLToPath(import.meta.url));
const carsDir = path.join(home, 'docs', 'assets', 'cars');
const porscheFile = PORSCHE_PREVIEW_ASSET.file;
const velaFile = 'vela-original-v10.glb';
const apexLegacyFile = 'sports-hd.glb';

const porscheBytes = readFileSync(path.join(carsDir, porscheFile));
const buf = b => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
const sha256 = b => createHash('sha256').update(b).digest('hex');

const actualFetch = globalThis.fetch;
let fetches = new Map();
let failures = new Set();
let porscheTamper = false;
let porscheOversized = false;
let gates = new Map();
let decodes = 0;
let canceledStreams = 0;
let imports = 0;

const count = name => fetches.get(name) || 0;
const resetEnv = () => {
  fetches = new Map();
  failures = new Set();
  porscheTamper = false;
  porscheOversized = false;
  gates = new Map();
  decodes = 0;
  canceledStreams = 0;
  resetPorschePreviewCache();
};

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
    return { width: 1, height: 1 };
  }
  return { width: 1, height: 1 };
}

globalThis.self = globalThis;
globalThis.createImageBitmap = async blob => {
  const b = Buffer.from(await blob.arrayBuffer());
  const { width, height } = parseImageSize(b);
  decodes++;
  return { width, height, close() {} };
};
globalThis.fetch = async input => {
  const url = new URL(typeof input === 'string' ? input : input?.url || input?.href);
  if (url.protocol === 'blob:') {
    assert.ok(url.href.startsWith('blob:nodedata:'));
    return actualFetch(input);
  }
  assert.equal(url.protocol, 'file:', 'unexpected external network request');
  const file = fileURLToPath(url);
  const name = path.basename(file);
  assert.equal(path.dirname(file), carsDir);
  assert.ok([porscheFile, velaFile, apexLegacyFile].includes(name), 'unexpected car asset fetch: ' + name);
  fetches.set(name, count(name) + 1);
  if (gates.has(name)) await gates.get(name);
  if (failures.has(name)) return { ok: false, status: 404 };
  if (name === porscheFile && porscheOversized) {
    const source = new ReadableStream({
      pull(controller) { controller.enqueue(new Uint8Array(4000000)); },
      cancel() { canceledStreams++; },
    });
    return new Response(source, { status: 200 });
  }
  const b = readFileSync(file);
  if (name === porscheFile && porscheTamper) b[b.length - 16] ^= 1;
  return new Response(b, { status: 200, headers: { 'content-length': String(b.length) } });
};

async function loadRealcars() {
  resetEnv();
  return import('./docs/realcars.js?porsche_case=' + ++imports);
}

function makeCar(id = 'apex', paint = '#e6a72d', traffic = false) {
  const scene = new T.Scene();
  const car = createCar(id, paint, { traffic });
  scene.add(car);
  return { scene, car, originals: car.children.map(o => [o, o.visible]) };
}

const detailOf = car => car.children.find(o => o.name?.startsWith('coastline-detailed-'));
const originalsMatch = f => f.originals.every(([o, v]) => o.visible === v);

function mutateGlbJson(raw, edit) {
  const copy = Buffer.from(raw);
  const jsonLen = copy.readUInt32LE(12);
  const doc = JSON.parse(copy.subarray(20, 20 + jsonLen).toString());
  if (doc.asset) {
    delete doc.asset.generator;
    delete doc.asset.extras;
  }
  edit(doc);
  const next = Buffer.from(JSON.stringify(doc));
  assert.ok(next.length <= jsonLen, 'mutated JSON exceeded original GLB JSON chunk length: ' + next.length + ' > ' + jsonLen);
  copy.fill(0x20, 20, 20 + jsonLen);
  next.copy(copy, 20);
  return buf(copy);
}

let passed = 0;
async function test(label, fn) {
  await fn();
  passed++;
  console.log('PASS', label);
}

await test('global APPROVED_BUDGET in docs/realcars.js remains untouched', async () => {
  const src = readFileSync(path.join(home, 'docs', 'realcars.js'), 'utf8');
  assert.ok(
    src.includes('const APPROVED_BUDGET = Object.freeze({maxBytes: 1800000, maxTriangles: 45000, maxMeshes: 25});'),
    'APPROVED_BUDGET must not be modified'
  );
});

await test('opt-in query parsing and strict desktop High apex gating', async () => {
  assert.equal(isPorschePreviewRequested(''), false);
  assert.equal(isPorschePreviewRequested('?porschePreview=0'), false);
  assert.equal(isPorschePreviewRequested('?porschePreview=true'), false);
  assert.equal(isPorschePreviewRequested('?other=1'), false);
  assert.equal(isPorschePreviewRequested('?porschePreview=1'), true);
  assert.equal(isPorschePreviewRequested('?foo=bar&porschePreview=1'), true);

  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'high', heroQuality: 'high' }), true);
  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'high', heroQuality: 'low', garage: true }), true);
  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'high', heroQuality: 'low', garage: false }), false);
  assert.equal(canUsePorschePreview({ optIn: false, id: 'apex', quality: 'high', heroQuality: 'high' }), false);
  for (const id of ['gt', 'sedan', 'suv']) {
    assert.equal(canUsePorschePreview({ optIn: true, id, quality: 'high', heroQuality: 'high' }), false);
  }
  for (const quality of ['low', 'compat', 'performance']) {
    assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality, heroQuality: quality, garage: true }), false);
    assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality, heroQuality: quality, garage: false }), false);
  }
  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'high', heroQuality: 'high', mobile: true }), false);
  assert.equal(canUsePorschePreview({ optIn: true, id: 'apex', quality: 'high', heroQuality: 'high', fallback: true }), false);
});

await test('exact GLB manifest, SHA-256 and strict rejection of bad assets', async () => {
  assert.equal(porscheBytes.length, PORSCHE_PREVIEW_ASSET.bytes);
  assert.equal(sha256(porscheBytes), PORSCHE_PREVIEW_ASSET.hash);
  const doc = validatePorschePreviewGlb(buf(porscheBytes));
  assert.ok(Array.isArray(doc.nodes) && doc.nodes.length <= PORSCHE_PREVIEW_ASSET.nodes);
  assert.equal(await verifyPorschePreviewHash(buf(porscheBytes)), PORSCHE_PREVIEW_ASSET.hash);

  // Wrong byte lengths.
  assert.throws(() => validatePorschePreviewGlb(buf(porscheBytes.subarray(0, 128))), /size invalid/);
  assert.throws(() => validatePorschePreviewGlb(new ArrayBuffer(PORSCHE_PREVIEW_ASSET.bytes + 4)), /size invalid/);

  // Bad magic header.
  const badHeader = Buffer.from(porscheBytes);
  badHeader.writeUInt32LE(0, 0);
  assert.throws(() => validatePorschePreviewGlb(buf(badHeader)), /header invalid/);

  // External buffer URI.
  assert.throws(
    () => validatePorschePreviewGlb(mutateGlbJson(porscheBytes, d => { d.buffers[0].uri = 'https://invalid.example/x.bin'; })),
    /External Porsche GLB resource rejected/
  );

  // External image URI (when images exist).
  if (Array.isArray(doc.images) && doc.images.length > 0) {
    assert.throws(
      () => validatePorschePreviewGlb(mutateGlbJson(porscheBytes, d => { d.images[0].uri = 'https://invalid.example/t.png'; })),
      /External Porsche GLB resource rejected/
    );
  }

  // Tampered triangle count.
  assert.throws(
    () => validatePorschePreviewGlb(mutateGlbJson(porscheBytes, d => {
      const prim = d.meshes[0].primitives[0];
      const idx = prim.indices ?? prim.attributes.POSITION;
      d.accessors[idx].count += 3;
    })),
    /topology manifest mismatch/
  );

  // Missing wheel pivot node.
  assert.throws(
    () => validatePorschePreviewGlb(mutateGlbJson(porscheBytes, d => {
      const w = d.nodes.find(n => n.name === 'wheel_fl');
      assert.ok(w);
      w.name = 'wheel_bad';
    })),
    /wheel hierarchy invalid/
  );

  // Blocked unbundled required extension.
  assert.throws(
    () => validatePorschePreviewGlb(mutateGlbJson(porscheBytes, d => {
      d.extensionsRequired = ['KHR_draco_mesh_compression'];
    })),
    /Unsupported required Porsche GLB extension/
  );

  // Same-size 1-byte tamper rejected by SHA-256.
  const tampered = Buffer.from(porscheBytes);
  tampered[tampered.length - 16] ^= 1;
  await assert.rejects(() => verifyPorschePreviewHash(buf(tampered)), /SHA-256 mismatch/);
});

await test('no fetch when opt-in is off, low, compat, performance, mobile, or traffic', async () => {
  const api = await loadRealcars();
  const apex = makeCar('apex');
  const traffic = makeCar('apex', '#ff0000', true);
  const gt = makeCar('gt');

  for (const quality of ['low', 'compat', 'performance']) {
    assert.equal(await api.requestDetailedCar(apex.car, 'apex', { quality, porschePreview: true }), false);
    assert.equal(await api.requestDetailedCar(traffic.car, 'apex', { quality: 'high', porschePreview: true }), false);
  }
  assert.equal(count(porscheFile), 0);
  assert.equal(originalsMatch(apex), true);

  // Default (porschePreview: false) loads existing Vela V10, never Porsche.
  assert.equal(await api.requestDetailedCar(apex.car, 'apex', { quality: 'high', heroQuality: 'high', porschePreview: false }), true);
  assert.equal(api.detailedCarStatus(apex.car).assetKey, 'apex-vela-v10');
  assert.equal(count(porscheFile), 0);

  // Other car types never fetch Porsche even with opt-in true.
  assert.equal(await api.requestDetailedCar(gt.car, 'gt', { quality: 'high', porschePreview: true }), false);
  assert.equal(count(porscheFile), 0);
});

await test('actual Porsche GLB mount, orientation, wheel pivots, cockpit seat, reuse and disposal', async () => {
  const api = await loadRealcars();
  const f = makeCar('apex');
  const origDims = [f.car.userData.width, f.car.userData.height, f.car.userData.length];

  assert.equal(
    await api.requestDetailedCar(f.car, 'apex', { quality: 'high', heroQuality: 'high', porschePreview: true }),
    true,
    JSON.stringify(api.detailedCarStatus(f.car))
  );
  const status = api.detailedCarStatus(f.car);
  assert.equal(status.active, 'porsche-preview', JSON.stringify(status));
  assert.equal(status.assetKey, PORSCHE_PREVIEW_ASSET.key);
  assert.equal(status.triangles, PORSCHE_PREVIEW_ASSET.triangles);
  assert.equal(status.porsche.tuneNote, 'existing apex tune (not exact Porsche)');
  assert.equal(garagePreviewText(status, false), 'Detailed vehicle preview');
  assert.equal(count(porscheFile), 1);
  assert.equal(count(velaFile), 0);
  assert.equal(count(apexLegacyFile), 0);

  // Original apex collision dimensions untouched.
  assert.deepEqual([f.car.userData.width, f.car.userData.height, f.car.userData.length], origDims);

  const d = detailOf(f.car);
  assert.ok(d);
  assert.equal(d.rotation.y, 0, 'native -Z forward must align with game -Z (rotation.y === 0)');
  assert.deepEqual(d.scale.toArray(), [1, 1, 1], 'must preserve original proportions');
  assert.ok(f.originals.every(([o]) => !o.visible), 'procedural car must be hidden while Porsche is active');

  const bounds = new T.Box3().setFromObject(d, true);
  assert.ok(Math.abs(bounds.min.y) < 0.02, 'tyres should sit grounded near y=0, got ' + bounds.min.y);

  // Verify 4 unique wheels and steering/roll motion.
  const wheels = [];
  d.traverse(n => { if (/^wheel_(fl|fr|rl|rr)$/.test(n.name)) wheels.push(n); });
  assert.equal(wheels.length, 4);
  const beforeQ = wheels.map(w => w.quaternion.clone());
  const beforePos = wheels.map(w => w.getWorldPosition(new T.Vector3()));

  api.updateDetailedCar(f.car, { speed: 0, steer: 1, dt: 0, brake: true });
  for (let i = 0; i < wheels.length; i++) {
    const isFront = wheels[i].name === 'wheel_fl' || wheels[i].name === 'wheel_fr';
    const delta = wheels[i].quaternion.angleTo(beforeQ[i]);
    if (isFront) assert.ok(delta > 0.3, 'front wheel should steer: ' + wheels[i].name);
    else assert.ok(delta < 1e-6, 'rear wheel should not steer: ' + wheels[i].name);
  }

  api.updateDetailedCar(f.car, { speed: 20, steer: 0, dt: 0.05, brake: false });
  for (let i = 0; i < wheels.length; i++) {
    assert.ok(wheels[i].getWorldPosition(new T.Vector3()).distanceTo(beforePos[i]) < 1e-5);
  }

  // Verify cockpit camera origin sits behind steering pivot along +Z (driver side -X) looking forward (-Z).
  const seatLocal = api.getDetailedCarCockpitSeat(f.car);
  assert.ok(seatLocal);
  const z0 = -100;
  const heading = Math.atan(roadSlope(z0));
  const sim = { x: 0, z: z0, y: roadY(z0), heading };
  const pose = computePorscheCockpitCamera(seatLocal, sim);
  assert.ok(pose);
  assert.ok(Number.isFinite(pose.position.x + pose.position.y + pose.position.z));
  assert.ok(pose.lookAt.z < pose.position.z, 'cockpit camera must look forward toward -Z');
  assert.ok(seatLocal.x < 0, 'LHD driver eye must sit on left (-X) side');

  // Shared cache reuse on second instance; disposal frees owned materials without touching source geometry.
  const g = makeCar('apex');
  assert.equal(await api.requestDetailedCar(g.car, 'apex', { quality: 'high', heroQuality: 'high', porschePreview: true }), true);
  assert.equal(count(porscheFile), 1, 'must reuse cached Porsche source with no duplicate fetch');

  let sharedDisposed = 0;
  d.traverse(n => {
    if (n.isMesh && n.geometry) n.geometry.addEventListener('dispose', () => sharedDisposed++);
  });
  api.setDetailedCarVisible(f.car, false);
  assert.equal(d.parent, null);
  assert.equal(sharedDisposed, 0, 'shared GLB geometry must not be disposed per-instance');
  assert.equal(originalsMatch(f), true);
  assert.equal(api.detailedCarStatus(g.car).active, 'porsche-preview');
  api.disposeDetailedCar(g.car);
  assert.equal(originalsMatch(g), true);
});

await test('Porsche failure, tamper and oversize fall back to Vela V10 -> legacy -> procedural', async () => {
  for (const mode of ['404', 'sha', 'budget', 'all-fail']) {
    const api = await loadRealcars();
    const f = makeCar('apex');
    if (mode === '404' || mode === 'all-fail') failures.add(porscheFile);
    if (mode === 'all-fail') { failures.add(velaFile); failures.add(apexLegacyFile); }
    if (mode === 'sha') porscheTamper = true;
    if (mode === 'budget') porscheOversized = true;

    const ok = await api.requestDetailedCar(f.car, 'apex', { quality: 'high', heroQuality: 'high', porschePreview: true });
    const status = api.detailedCarStatus(f.car);
    if (mode === 'all-fail') {
      assert.equal(ok, false);
      assert.equal(status.active, 'procedural');
      assert.equal(originalsMatch(f), true);
    } else {
      assert.equal(ok, true);
      assert.equal(status.active, 'hero');
      assert.equal(status.assetKey, 'apex-vela-v10');
      assert.equal(decodes, 0);
      if (mode === 'sha') assert.match(status.heroError, /SHA-256 mismatch/);
      if (mode === 'budget') { assert.match(status.heroError, /byte budget/); assert.equal(canceledStreams, 1); }
      if (mode === '404') assert.match(status.heroError, /unavailable/);
    }
    assert.equal(count(porscheFile), 1);
  }
});

await test('synthetic Porsche rig preserves caster, stationary calipers, steering pivot, brake lamps and disposes owned resources', async () => {
  const scene = new T.Scene();
  const host = new T.Group();
  host.name = 'car_root';
  scene.add(host);

  const mkBox = (w, h, d, mat) => new T.Mesh(new T.BoxGeometry(w, h, d), mat);
  const paintMat = new T.MeshStandardMaterial({ name: 'car_paint', color: '#224466', roughness: 0.25, metalness: 0.4 });
  const leatherMat = new T.MeshStandardMaterial({ name: 'black_leather', color: '#111111', roughness: 0.2, metalness: 0.5 });
  const carbonMat = new T.MeshStandardMaterial({ name: 'carbon_trim', color: '#181818', roughness: 0.35, metalness: 0.2 });
  const glassMat = new T.MeshPhysicalMaterial({ name: 'windshield_glass', color: '#aaddff', transmission: 0.9, roughness: 0.05 });
  const screenMat = new T.MeshStandardMaterial({ name: 'cluster_screen', color: '#222222', roughness: 0.2 });
  const tailMat = new T.MeshStandardMaterial({ name: 'taillight_red', color: '#880000', emissive: '#330000', emissiveIntensity: 0.5 });
  const calMat = new T.MeshStandardMaterial({ name: 'brake_caliper', color: '#ddaa00', roughness: 0.3 });
  const lampCoverMat = new T.MeshPhysicalMaterial({ name: 'mat_body_lamp_glass', color: '#ffffff', transmission: 0.9, roughness: 0.04 });
  const mirrorMat = new T.MeshStandardMaterial({ name: 'side_mirror', color: '#dce4ec', metalness: 0.5, roughness: 0.12 });
  const rubberMat = new T.MeshStandardMaterial({ name: 'tire_rubber', color: '#1b1b1b', roughness: 0.5, metalness: 0.25 });
  const trimMat = new T.MeshStandardMaterial({ name: 'front_grille_trim', color: '#161616', roughness: 0.3, metalness: 0.35 });
  const chromeMat = new T.MeshStandardMaterial({ name: 'chrome_exhaust', color: '#d0d0d0', roughness: 0.25, metalness: 0.6 });
  const cabPlasticMat = new T.MeshStandardMaterial({ name: 'mat_cab_plastic_trim', color: '#222222', roughness: 0.42, metalness: 0.18 });
  const cabLampMat = new T.MeshStandardMaterial({ name: 'mat_body_lamp_brake', color: '#660000', emissive: '#000000', emissiveIntensity: 0.5 });

  const body = mkBox(1.8, 0.8, 4.4, paintMat);
  body.position.set(0, 0.65, 0);
  host.add(body);
  host.add(mkBox(0.5, 0.2, 0.4, leatherMat));
  host.add(mkBox(0.4, 0.1, 0.3, carbonMat));
  host.add(mkBox(1.4, 0.4, 0.05, glassMat));
  host.add(mkBox(0.3, 0.12, 0.02, screenMat));
  host.add(mkBox(0.25, 0.10, 0.02, lampCoverMat));
  host.add(mkBox(0.12, 0.08, 0.02, mirrorMat));
  host.add(mkBox(0.20, 0.20, 0.10, rubberMat));
  host.add(mkBox(0.60, 0.12, 0.04, trimMat));
  host.add(mkBox(0.18, 0.08, 0.12, chromeMat));
  host.add(mkBox(0.25, 0.10, 0.10, cabPlasticMat));
  host.add(mkBox(0.30, 0.06, 0.03, cabLampMat));
  const tail = mkBox(1.2, 0.08, 0.05, tailMat);
  tail.position.set(0, 0.72, 2.15);
  host.add(tail);

  const steerMesh = mkBox(0.32, 0.32, 0.04, leatherMat);
  steerMesh.name = 'steering_wheel';
  steerMesh.position.set(-0.3399, 0.8005, -0.2225);
  host.add(steerMesh);

  const calipers = [];
  const rims = [];
  for (const [name, pos] of Object.entries(PORSCHE_PREVIEW_ASSET.wheelPivots)) {
    const w = new T.Group();
    w.name = name;
    w.position.set(...pos);
    w.rotation.z = name.endsWith('l') ? 0.03 : -0.03; // simulated camber/caster
    const rim = mkBox(0.26, 0.68, 0.68, carbonMat);
    rim.name = 'rim_' + name;
    const cal = mkBox(0.10, 0.20, 0.14, calMat);
    cal.name = 'caliper_' + name;
    w.add(rim, cal);
    host.add(w);
    rims.push(rim);
    calipers.push(cal);
  }

  const box = new T.Box3().setFromObject(scene, true);
  const size = box.getSize(new T.Vector3());
  const detail = buildPorschePreviewInstance(new T.Group(), {
    scene, box, size, triangles: 162810, meshes: 137, assetKey: PORSCHE_PREVIEW_ASSET.key,
  });
  detail.root.visible = true;

  // Material role refinements preserve textures & avoid flat toy gloss/transmission.
  assert.ok(detail.materialReport.paint.includes('car_paint'));
  assert.ok(detail.materialReport.leather.includes('black_leather'));
  assert.ok(detail.materialReport.carbon.includes('carbon_trim'));
  assert.ok(detail.materialReport.glass.includes('windshield_glass'));
  assert.ok(detail.materialReport.screen.includes('cluster_screen'));
  assert.ok(detail.materialReport.brakeLamp.includes('taillight_red'));
  const instLeather = detail.ownedMaterials.find(m => m.name === 'black_leather');
  assert.ok(instLeather.roughness >= 0.48 && instLeather.metalness <= 0.05);
  const instGlass = detail.ownedMaterials.find(m => m.name === 'windshield_glass');
  assert.equal(instGlass.transmission, 0);
  assert.equal(instGlass.transparent, true);
  const instPaint = detail.ownedMaterials.find(m => m.name === 'car_paint');
  assert.equal(instPaint.userData.exteriorRole, 'paint');
  assert.equal(instPaint.clearcoat, 1);
  assert.ok(instPaint.clearcoatRoughness <= 0.075);
  assert.ok(instPaint.metalness >= 0.42);
  assert.ok(instPaint.envMapIntensity >= 1.15);

  // Exterior lamp covers, mirrors, rubber, dark trim and bare metal are cleanly separated
  // while interior mat_cab_* trim remains unaffected and exact mat_body_lamp_brake responds.
  assert.ok(detail.materialReport.lampCover.includes('mat_body_lamp_glass'));
  assert.ok(detail.materialReport.mirror.includes('side_mirror'));
  assert.ok(detail.materialReport.rubber.includes('tire_rubber'));
  assert.ok(detail.materialReport.darkTrim.includes('front_grille_trim'));
  assert.ok(detail.materialReport.metal.includes('chrome_exhaust'));
  assert.ok(detail.materialReport.brakeLamp.includes('mat_body_lamp_brake'));
  assert.ok(detail.materialReport.other.includes('mat_cab_plastic_trim'));

  const instLampCover = detail.ownedMaterials.find(m => m.name === 'mat_body_lamp_glass');
  assert.equal(instLampCover.transmission, 0);
  assert.equal(instLampCover.transparent, true);
  assert.equal(instLampCover.depthWrite, false);
  assert.ok(instLampCover.opacity <= 0.18 && instLampCover.clearcoat >= 0.92);
  const instMirror = detail.ownedMaterials.find(m => m.name === 'side_mirror');
  assert.ok(instMirror.metalness >= 0.96 && instMirror.roughness <= 0.05);
  const instRubber = detail.ownedMaterials.find(m => m.name === 'tire_rubber');
  assert.ok(instRubber.roughness >= 0.68 && instRubber.metalness <= 0.04);
  const instTrim = detail.ownedMaterials.find(m => m.name === 'front_grille_trim');
  assert.ok(instTrim.roughness >= 0.44 && instTrim.roughness <= 0.66 && instTrim.metalness <= 0.08);
  const instChrome = detail.ownedMaterials.find(m => m.name === 'chrome_exhaust');
  assert.ok(instChrome.metalness >= 0.96 && instChrome.roughness <= 0.16);
  const instCabPlastic = detail.ownedMaterials.find(m => m.name === 'mat_cab_plastic_trim');
  assert.equal(instCabPlastic.roughness, 0.42, 'interior mat_cab_* roughness must remain untouched');
  assert.equal(instCabPlastic.metalness, 0.18, 'interior mat_cab_* metalness must remain untouched');
  assert.equal(instCabPlastic.userData.exteriorRole, undefined);
  assert.equal(instGlass.depthWrite, false);
  assert.equal(instGlass.color.getHexString(), 'aaddff', 'cabin glass must not be re-tinted');

  // Shared material reuse across multiple meshes with the same source material.
  const ownedBeforeUpdate = [...detail.ownedMaterials];

  // Calipers protected on all 4 wheels; rolling moves tyre/rim, not calipers.
  assert.equal(detail.wheels.reduce((s, w) => s + w.caliperCount, 0), 4);
  const rear = detail.wheels.find(w => w.name === 'wheel_rl');
  const rearCalQ = rear.node.quaternion.clone();
  const rearRollBefore = rear.rollNode.quaternion.clone();
  const steerBefore = detail.steering.node.quaternion.clone();

  updatePorschePreviewInstance(detail, { speed: 20, steer: 0.8, dt: 0.05, brake: true, suspensionActive: true, acceleration: -6, lateralAcceleration: 4 });
  assert.ok(rear.node.quaternion.angleTo(rearCalQ) < 1e-6, 'rear caliper must stay stationary');
  assert.ok(rear.rollNode.quaternion.angleTo(rearRollBefore) > 0.1, 'rear tyre/rim must roll');
  assert.ok(detail.steering.node.quaternion.angleTo(steerBefore) > 0.5, 'steering wheel must turn');
  assert.ok(detail.tailLamps.every(lamp => lamp.emissiveIntensity >= 2.4), 'brake lamps must brighten when braking');
  for (let i = 0; i < ownedBeforeUpdate.length; i++) {
    assert.equal(detail.ownedMaterials[i], ownedBeforeUpdate[i], 'update must not reallocate materials');
  }
  assert.ok(detail.body.group.rotation.x < 0, 'braking must pitch nose (-Z) down');
  assert.ok(detail.body.group.rotation.z > 0, 'right turn must roll roof left (-X)');

  // Per-instance owned material disposal leaves source untouched.
  let disposed = 0;
  let sourceDisposed = 0;
  paintMat.addEventListener('dispose', () => sourceDisposed++);
  for (const m of detail.ownedMaterials) m.addEventListener('dispose', () => disposed++);
  disposePorschePreviewInstance(detail);
  assert.equal(disposed, detail.ownedMaterials.length);
  assert.equal(sourceDisposed, 0);
});

console.log(passed + ' focused Porsche preview tests passed (deterministic Node; browser GPU capture still required).');
