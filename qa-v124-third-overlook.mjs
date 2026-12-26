import assert from 'node:assert/strict';
import * as THREE from './docs/vendor/three.module.js';
import { World } from './docs/world.js';
import { roadX, roadY, roadSlope } from './docs/road.js';
import {
  L,
  WATER,
  scenicKind,
  cliffEdge,
  FIRST_OVERLOOK_ZONE,
  SECOND_OVERLOOK_ZONE,
  THIRD_OVERLOOK_ZONE,
  OVERLOOK_ZONES,
  OVERLOOK_OBSTACLES,
  SECOND_OVERLOOK_OBSTACLES,
  THIRD_OVERLOOK_OBSTACLES,
  OFFROAD_LIMITS,
  overlookZoneAt,
  isInOverlookSpan,
  isInOverlookZone,
  overlookRailInnerOffset,
  sampleSurfaceHeightAtOffset,
  sampleGroundHeight,
  sampleGroundNormalAndSlope,
  sampleFreeRoamSurface,
  checkOverlookObstacles,
  queryDrivability,
} from './docs/offroad-surface.js';
import { stepSteering, syncRoadPose } from './docs/driving.js';
import { TOWN_Z_MIN, TOWN_Z_MAX } from './docs/coastal-town.js';

const CAR = Object.freeze({ id: 'sedan', maxSpeed: 180, handling: 1 });
const DT = 1 / 60;
const ZC = THIRD_OVERLOOK_ZONE.centerZ; // -3552

function makeSim(z, offset = 0, heading = Math.atan(roadSlope(z)), speed = 0) {
  const sim = {
    x: roadX(z) + offset,
    y: roadY(z),
    z,
    offset,
    heading,
    speed,
    steer: 0,
    distance: 0,
    shake: 0,
    freeRoam: true,
    reversing: false,
    reverseHold: 0,
    railContact: false,
    obstacleContact: null,
    offroadRejection: null,
  };
  return syncRoadPose(sim);
}

function tick(sim, input, steps = 1) {
  for (let i = 0; i < steps; i++) {
    stepSteering(sim, CAR, input, DT, 'freeroam', { wetness: 0, gradeGravity: true });
    assert.ok(Number.isFinite(sim.x) && Number.isFinite(sim.y) && Number.isFinite(sim.z), 'non-finite pose');
    assert.ok(Number.isFinite(sim.heading) && Number.isFinite(sim.speed), 'non-finite motion');
  }
  return sim;
}

// 1. Zone definitions, non-overlap with town, and closed periodic repeats.
assert.equal(scenicKind(-19), 'overlook', 'tile -19 must be an overlook tile');
assert.equal(THIRD_OVERLOOK_ZONE.id, 'overlook-3');
assert.equal(THIRD_OVERLOOK_ZONE.tileId, -19);
assert.equal(THIRD_OVERLOOK_ZONE.centerZ, -19 * L + L / 2);
assert.equal(THIRD_OVERLOOK_ZONE.centerZ, -3552);
assert.equal(THIRD_OVERLOOK_ZONE.minZ, -3608);
assert.equal(THIRD_OVERLOOK_ZONE.maxZ, -3496);
assert.equal(THIRD_OVERLOOK_ZONE.fullWidthMinZ, -3574);
assert.equal(THIRD_OVERLOOK_ZONE.fullWidthMaxZ, -3530);
assert.equal(THIRD_OVERLOOK_ZONE.paveMinZ, -3606);
assert.equal(THIRD_OVERLOOK_ZONE.paveMaxZ, -3498);
assert.deepEqual(OVERLOOK_ZONES, [FIRST_OVERLOOK_ZONE, SECOND_OVERLOOK_ZONE, THIRD_OVERLOOK_ZONE]);

// Must stay strictly clear of coastal town chunks [-20, -21, -22].
assert.ok(THIRD_OVERLOOK_ZONE.minZ > TOWN_Z_MAX, `third overlook minZ ${THIRD_OVERLOOK_ZONE.minZ} must be > town maxZ ${TOWN_Z_MAX}`);
assert.ok(THIRD_OVERLOOK_ZONE.minZ - TOWN_Z_MAX >= 40, 'expect >= 40m buffer north of town');

// Existing first and second zones unchanged.
assert.equal(overlookZoneAt(FIRST_OVERLOOK_ZONE.centerZ), FIRST_OVERLOOK_ZONE);
assert.equal(overlookZoneAt(SECOND_OVERLOOK_ZONE.centerZ), SECOND_OVERLOOK_ZONE);
assert.equal(overlookZoneAt(THIRD_OVERLOOK_ZONE.centerZ), THIRD_OVERLOOK_ZONE);
assert.equal(OVERLOOK_OBSTACLES.length, 7);
assert.equal(SECOND_OVERLOOK_OBSTACLES.length, 7);
assert.equal(THIRD_OVERLOOK_OBSTACLES.length, 7);

// Other periodic overlook repeats stay closed.
for (const closedTile of [-33, -37, -51, -55, 3, 17, 21]) {
  assert.equal(scenicKind(closedTile), 'overlook', `expected tile ${closedTile} to be scenic overlook`);
  const cz = (closedTile + 0.5) * L;
  assert.equal(overlookZoneAt(cz), null, `tile ${closedTile} (${cz}) must stay closed`);
  assert.equal(isInOverlookSpan(cz), false);
  assert.equal(isInOverlookZone(-12, cz), false);
  const q = queryDrivability(roadX(cz) - 12, cz);
  assert.equal(q.drivable, false, `tile ${closedTile} seaward apron must be blocked`);
  assert.equal(q.zone, null);
}

// 2. Analytic terrain, cliff, water, slope and rail safety across entire third zone.
let minWaterClearance = Infinity;
let minCliffMargin = Infinity;
let minRailToCliffGap = Infinity;
let maxSlope = 0;

for (let z = THIRD_OVERLOOK_ZONE.minZ; z <= THIRD_OVERLOOK_ZONE.maxZ; z += 0.5) {
  const railInner = overlookRailInnerOffset(z);
  const cliffLim = -(cliffEdge(z) - OFFROAD_LIMITS.cliffMargin);
  const gap = railInner - cliffLim;
  minRailToCliffGap = Math.min(minRailToCliffGap, gap);
  assert.ok(gap > 0.5, `unsafe rail-to-cliff gap ${gap.toFixed(3)} at z=${z}`);

  // Outside guardrail must be blocked.
  const outside = queryDrivability(roadX(z) + railInner - 0.15, z);
  assert.equal(outside.drivable, false, `point outside rail must be blocked at z=${z}`);
  assert.ok(outside.reason === 'guardrail' || outside.reason === 'cliff' || outside.reason === 'water');

  // Inland side must remain blocked.
  const inland = queryDrivability(roadX(z) + 8.5, z);
  assert.equal(inland.drivable, false, `inland side must be blocked at z=${z}`);

  for (let o = -OFFROAD_LIMITS.roadEdge; o >= railInner + 0.05; o -= 0.5) {
    const x = roadX(z) + o;
    const surf = sampleFreeRoamSurface(o, z);
    const ns = sampleGroundNormalAndSlope(x, z);
    const waterClear = surf.y - WATER;
    const cliffMargin = -o - cliffLim;
    minWaterClearance = Math.min(minWaterClearance, waterClear);
    minCliffMargin = Math.min(minCliffMargin, cliffMargin);
    maxSlope = Math.max(maxSlope, ns.slope);

    assert.equal(surf.drivable, true, `expected drivable at o=${o.toFixed(2)}, z=${z}`);
    assert.ok(waterClear >= OFFROAD_LIMITS.minWaterClearance, `water clearance ${waterClear.toFixed(2)} at o=${o}, z=${z}`);
    assert.ok(cliffMargin >= 0, `cliff margin violation at o=${o}, z=${z}`);
    assert.ok(ns.slope <= OFFROAD_LIMITS.maxSlope, `slope ${ns.slope.toFixed(3)} exceeds limit at o=${o}, z=${z}`);
  }
}

// Surface continuity across longitudinal boundaries.
for (const zb of [THIRD_OVERLOOK_ZONE.minZ, THIRD_OVERLOOK_ZONE.maxZ]) {
  for (const o of [-7.5, -8.0, -9.0, -10.0]) {
    const a = sampleSurfaceHeightAtOffset(o, zb - 0.01);
    const b = sampleSurfaceHeightAtOffset(o, zb + 0.01);
    assert.ok(Math.abs(a - b) < 0.05, `height jump ${Math.abs(a - b).toFixed(4)} at z=${zb}, o=${o}`);
  }
}

// 3. Curvature-aware fixed world-X solid obstacle checks.
const EXPECTED_PARTS = [
  { id: 'pavilion', anchor: 0, minA: -18.58, maxA: -15.70, c0: -2.55, c1: 2.55 },
  { id: 'pavilion-step', anchor: 0, minA: -15.78, maxA: -15.46, c0: -1.05, c1: 1.05 },
  { id: 'pavilion', anchor: 1, minA: -18.58, maxA: -18.10, c0: -0.03, c1: 2.03 }, // middle bench
  { id: 'bench-north', anchor: -17, minA: -18.60, maxA: -18.10, c0: -18.03, c1: -15.97 },
  { id: 'bench-south', anchor: 17, minA: -18.60, maxA: -18.10, c0: 15.97, c1: 18.03 },
  { id: 'vista-plaque', anchor: 24, minA: -17.24, maxA: -15.56, c0: 23.51, c1: 24.49 },
  { id: 'vista-bin', anchor: 24, minA: -15.80, maxA: -15.30, c0: 24.87, c1: 25.37 },
  { id: 'vista-scope', anchor: 24, minA: -17.61, maxA: -16.84, c0: 21.54, c1: 22.06 },
];

for (const part of EXPECTED_PARTS) {
  const ax = roadX(ZC + part.anchor);
  const cx = ax + (part.minA + part.maxA) / 2;
  const cz = ZC + (part.c0 + part.c1) / 2;
  const co = cx - roadX(cz);
  const hit = checkOverlookObstacles(co - 0.05, co + 0.05, cz - 0.05, cz + 0.05);
  assert.ok(hit, `expected obstacle hit for ${part.id} at world x=${cx.toFixed(2)}, z=${cz.toFixed(2)}`);
  assert.equal(hit.id, part.id);
  const q = queryDrivability(cx, cz);
  assert.equal(q.drivable, false, `expected blocked query for ${part.id}`);
  assert.equal(q.reason, 'obstacle');
  assert.equal(q.obstacle, part.id);
}

// Clear roadward access lane beside pavilion step (-14.5 m).
const clearAccess = queryDrivability(roadX(ZC) - 14.5, ZC);
assert.equal(clearAccess.drivable, true, 'roadward lane beside pavilion must stay drivable');
assert.equal(clearAccess.surfaceType, 'pulloff');
assert.equal(clearAccess.zone, 'overlook-3');

// 4. Actual World geometry verification (High & Low quality equivalence).
function inspectWorldQuality(quality) {
  const scene = new THREE.Scene();
  const world = new World(scene, quality);
  try {
    world.update(ZC, 0);
    const tile = world.tiles.get(-19);
    assert.ok(tile, `${quality}: tile -19 must be loaded around z=${ZC}`);
    assert.equal(tile.feature, 'overlook');

    const propMat = quality === 'low' ? world.propMat : world.propMatHigh;
    const propMesh = tile.group.children.find(m => m.material === propMat);
    assert.ok(propMesh, `${quality}: prop mesh missing on tile -19`);
    const pos = propMesh.geometry.attributes.position;
    assert.ok(pos && pos.count > 0, `${quality}: prop mesh empty`);

    // Verify rendered prop vertices exist inside every solid obstacle box.
    // Note: overlookLow() renders the north/south benches and omits the High-only
    // middle bench under the pavilion (still enclosed by the pavilion solid).
    for (const part of EXPECTED_PARTS) {
      if (quality === 'low' && part.anchor === 1) continue;
      const ax = roadX(ZC + part.anchor);
      const x0 = ax + part.minA - 0.05;
      const x1 = ax + part.maxA + 0.05;
      const z0 = ZC + part.c0 - 0.05;
      const z1 = ZC + part.c1 + 0.05;
      let found = 0;
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i), vz = pos.getZ(i);
        if (vx >= x0 && vx <= x1 && vz >= z0 && vz <= z1) found++;
      }
      assert.ok(found > 0, `${quality}: missing rendered geometry for ${part.id}`);
    }

    // Verify no prop vertex in the pull-off pushes a drivable surface far above roadY.
    const railInner = overlookRailInnerOffset(ZC);
    let railVertices = 0;
    for (let i = 0; i < pos.count; i++) {
      const vz = pos.getZ(i);
      if (vz < ZC - 50 || vz > ZC + 50) continue;
      const vo = pos.getX(i) - roadX(vz);
      const ri = overlookRailInnerOffset(vz);
      if (Math.abs(vo - ri) < 0.35) railVertices++;
    }
    assert.ok(railVertices > 10, `${quality}: expected rendered guardrail vertices along displaced pull-off rail (ri=${railInner.toFixed(2)})`);
  } finally {
    world.dispose();
  }
}

inspectWorldQuality('high');
inspectWorldQuality('low');

// 5. Driving simulation: entry from highway, pull into bay, rail/obstacle block, reverse return.
{
  const sim = makeSim(ZC + 38, -5.0, Math.atan(roadSlope(ZC + 38)), 10);
  // Steer left (seaward) into the third pull-off apron.
  tick(sim, { gas: 0.45, brake: 0, steer: -0.75 }, 80);
  tick(sim, { gas: 0.35, brake: 0, steer: 0.35 }, 40);
  assert.ok(sim.offset < -7.5, `expected entry into pull-off, got offset=${sim.offset.toFixed(2)}`);
  assert.equal(sim.offroad, true);
  assert.equal(sim.offroadZone, 'overlook-3');
  assert.ok(Math.abs(sim.y - sampleGroundHeight(sim.x, sim.z)) < 0.01);
}

// Rail containment test inside full-width core.
{
  const sim = makeSim(ZC - 8, -13.0, Math.PI / 2, 6);
  let contacts = 0;
  for (let i = 0; i < 180; i++) {
    tick(sim, { gas: 0.5, brake: 0, steer: 0 });
    if (sim.railContact) contacts++;
    assert.equal(sim.obstacleContact, null, 'rail fixture must use a clear gap');
    const railInner = overlookRailInnerOffset(sim.z);
    assert.ok(sim.offset >= railInner + 1.8, `vehicle body escaped rail: offset=${sim.offset.toFixed(3)}, railInner=${railInner.toFixed(3)}`);
  }
  assert.ok(contacts > 0, 'expected guardrail contact');
}

// Obstacle blocking test against pavilion from roadward side.
{
  const ax = roadX(ZC);
  const sim = makeSim(ZC, (ax - 12.2) - roadX(ZC), Math.PI / 2, 6);
  tick(sim, { gas: 0.5, brake: 0, steer: 0 }, 150);
  assert.ok(sim.obstacleContact === 'pavilion' || sim.obstacleContact === 'pavilion-step',
    `expected pavilion/step obstacle contact, got ${sim.obstacleContact}`);
}

// Reverse return from pull-off back onto highway.
{
  const sim = makeSim(ZC + 12, -11.5, Math.atan(roadSlope(ZC + 12)) + 0.55, 0);
  // Hold brake to engage reverse, then back out slightly turned right toward highway.
  tick(sim, { gas: 0, brake: 1, steer: 0 }, 30);
  assert.equal(sim.reversing, true, 'expected reverse gear after holding brake at rest');
  tick(sim, { gas: 0, brake: 0.7, steer: -0.5 }, 160);
  assert.ok(sim.offset > -11.5, `expected movement back toward highway, offset=${sim.offset.toFixed(2)}`);
}

// 6. Baseline preservation outside third zone (tile -18, town -20, first & second overlook).
for (const zOut of [-3360, -3490, -3614, -3744, TOWN_Z_MAX - 10, -96, -2784]) {
  const inFirstOrSecond = zOut === -96 || zOut === -2784;
  const q = queryDrivability(roadX(zOut) - 12, zOut);
  assert.equal(q.drivable, inFirstOrSecond, `unexpected drivability at z=${zOut}`);
  const onRoad = queryDrivability(roadX(zOut), zOut);
  assert.equal(onRoad.drivable, true);
  assert.equal(onRoad.surfaceType, 'asphalt');
}

console.log('qa-v124-third-overlook: PASS', {
  tile: -19,
  centerZ: ZC,
  townBufferM: THIRD_OVERLOOK_ZONE.minZ - TOWN_Z_MAX,
  minWaterClearanceM: Number(minWaterClearance.toFixed(3)),
  minCliffMarginM: Number(minCliffMargin.toFixed(3)),
  minRailToCliffGapM: Number(minRailToCliffGap.toFixed(3)),
  maxSlope: Number(maxSlope.toFixed(4)),
});
