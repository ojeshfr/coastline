// QA script for V104 traffic visual realism: near-LOD front turn indicator wrap & tangent alignment.
// Run from repo root with: node qa-v104-traffic-visual.mjs
import assert from 'node:assert/strict';
import * as THREE from './docs/vendor/three.module.js';
import { Traffic } from './docs/traffic.js';

const FRONT_WRAP = Object.freeze({ van: 0.085, suv: 0.135, sedan: 0.135, gt: 0.175, apex: 0.175 });
const NEAR_TOL = 0.004;

function checkIndicator(traffic, actor, label, expectedNear) {
  const mesh = traffic._indicators;
  assert.ok(mesh, 'indicators InstancedMesh should exist');
  assert.equal(mesh.count, 2, `${label}: expected exactly 2 indicator instances (front + rear)`);
  assert.equal(mesh.visible, true, `${label}: indicators mesh should be visible`);

  const invCar = new THREE.Matrix4().compose(
    actor.model.position,
    actor.model.quaternion,
    new THREE.Vector3(1, 1, 1)
  ).invert();
  const inst = new THREE.Matrix4();
  const localMat = new THREE.Matrix4();
  const pos = new THREE.Vector3();
  const quat = new THREE.Quaternion();
  const scale = new THREE.Vector3();
  const euler = new THREE.Euler();

  // instance 0 is front (end = -1), instance 1 is rear (end = +1)
  mesh.getMatrixAt(0, inst);
  localMat.multiplyMatrices(invCar, inst).decompose(pos, quat, scale);
  euler.setFromQuaternion(quat, 'YXZ');

  const half = actor.length * 0.5;
  const lx = actor.signalSide * actor.width * 0.335;
  assert.ok(Math.abs(pos.x - lx) < NEAR_TOL, `${label}: front lx mismatch (${pos.x} vs ${lx})`);

  const wrap = FRONT_WRAP[actor.type];
  if (expectedNear) {
    const ffw = actor.width * 0.415;
    const u = Math.min(1, Math.max(0, Math.abs(lx) / ffw));
    const expectedLz = -half + wrap * u * u - 0.042;
    const expectedYaw = -actor.signalSide * Math.atan((2 * wrap * Math.abs(lx)) / (ffw * ffw));
    assert.ok(Math.abs(pos.z - expectedLz) < NEAR_TOL, `${label}: near front lz mismatch (${pos.z} vs ${expectedLz})`);
    assert.ok(pos.z > -half - 0.046 + 0.04, `${label}: near front indicator must not float ahead of curved headlamp`);
    assert.ok(Math.abs(euler.y - expectedYaw) < 0.01, `${label}: near front yaw mismatch (${euler.y} vs ${expectedYaw})`);
    assert.equal(Math.sign(euler.y), -actor.signalSide, `${label}: near front yaw sign must hug bumper corner`);
  } else {
    const expectedLz = -(half + 0.046);
    assert.ok(Math.abs(pos.z - expectedLz) < NEAR_TOL, `${label}: far front lz mismatch (${pos.z} vs ${expectedLz})`);
    assert.ok(Math.abs(euler.y) < 0.005, `${label}: far front yaw should be 0 (got ${euler.y})`);
  }

  mesh.getMatrixAt(1, inst);
  localMat.multiplyMatrices(invCar, inst).decompose(pos, quat, scale);
  euler.setFromQuaternion(quat, 'YXZ');
  assert.ok(Math.abs(pos.z - (half + 0.046)) < NEAR_TOL, `${label}: rear lz mismatch (${pos.z} vs ${half + 0.046})`);
  assert.ok(Math.abs(euler.y) < 0.005, `${label}: rear yaw should be 0 (got ${euler.y})`);
}

for (const quality of ['low', 'medium', 'high']) {
  const scene = new THREE.Scene();
  const traffic = new Traffic(scene, quality);
  const indicatorMeshes = scene.children.filter(c => c.name === 'Traffic • indicators');
  assert.equal(indicatorMeshes.length, 1, `${quality}: must keep a single indicators InstancedMesh`);

  // Check every class present in the pool at near LOD, both signal sides, plus far/hysteresis LOD.
  const seen = new Set();
  for (const a of traffic.actors) {
    if (!FRONT_WRAP[a.type] || seen.has(a.type)) continue;
    seen.add(a.type);
    for (const b of traffic.actors) {
      b.active = false;
      b.signalOn = false;
      b.signalSide = 0;
    }
    a.active = true;
    a.signalOn = true;
    traffic._z = 0;

    // Near LOD (distance 30 m), both left and right signals.
    for (const side of [-1, 1]) {
      a.signalSide = side;
      a.z = -30;
      traffic._render(a, 0);
      assert.equal(a.farLod, false, `${quality}/${a.type}: should be near LOD at 30 m`);
      traffic._syncIndicators();
      checkIndicator(traffic, a, `${quality}/${a.type}/near/side=${side}`, true);
    }

    // Far LOD (distance 130 m).
    a.signalSide = 1;
    a.z = -130;
    traffic._render(a, 0);
    assert.equal(a.farLod, true, `${quality}/${a.type}: should be far LOD at 130 m`);
    traffic._syncIndicators();
    checkIndicator(traffic, a, `${quality}/${a.type}/far/130m`, false);

    // Hysteresis zone while still far (110 m > 95 m).
    a.z = -110;
    traffic._render(a, 0);
    assert.equal(a.farLod, true, `${quality}/${a.type}: should remain far LOD at 110 m`);
    traffic._syncIndicators();
    checkIndicator(traffic, a, `${quality}/${a.type}/far-hyst/110m`, false);

    // Return to near LOD (90 m <= 95 m).
    a.z = -90;
    traffic._render(a, 0);
    assert.equal(a.farLod, false, `${quality}/${a.type}: should return to near LOD at 90 m`);
    traffic._syncIndicators();
    checkIndicator(traffic, a, `${quality}/${a.type}/near-return/90m`, true);
  }

  if (quality === 'high') {
    for (const type of Object.keys(FRONT_WRAP)) {
      assert.ok(seen.has(type), `high quality pool should include class ${type}`);
    }
  }

  // Presentation toggle must still hide indicators cleanly.
  traffic.setPresentationVisible(false);
  assert.equal(traffic._indicators.visible, false, `${quality}: indicators must hide in garage presentation`);
  traffic.setPresentationVisible(true);
}

console.log('PASS qa-v104-traffic-visual: near-LOD front indicators seated & angled across classes and LOD hysteresis.');
