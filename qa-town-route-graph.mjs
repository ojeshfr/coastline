// Standalone QA test suite for docs/town-route-graph.js (Stage 2a foundation).
// Run with: node qa-town-route-graph.mjs
// Verifies pure math, immutability, endpoints/tangents, curvature/grade bounds,
// finite domain, closest-point projection near corners, bidirectional heading
// hysteresis, deterministic reserved envelope, and untouched global C1 route.
import assert from 'node:assert/strict';
import { roadX, roadSlope, roadY, roadGrade, roadMetric } from './docs/road.js';
import {
  TOWN_ROUTE_STAGE,
  TOWN_BRANCH_CHUNK_ID,
  TOWN_BRANCH_CHUNK_Z_MIN,
  TOWN_BRANCH_CHUNK_Z_MAX,
  C1_ID,
  C1_HALF_WIDTH,
  C1_WIDTH,
  C1_RIGHT_LANE_OFFSET,
  BRANCH_ID,
  BRANCH_Z_START,
  BRANCH_Z_END,
  BRANCH_SPAN_Z,
  BRANCH_MID_Z,
  BRANCH_PEAK_OFFSET,
  BRANCH_ASPHALT_HALF_WIDTH,
  BRANCH_CORRIDOR_HALF_WIDTH,
  BRANCH_RESERVED_HALF_WIDTH,
  BRANCH_RESERVE_Z_MIN,
  BRANCH_RESERVE_Z_MAX,
  SOUTH_JUNCTION,
  NORTH_JUNCTION,
  C1_ROUTE_DESCRIPTOR,
  TOWN_BRANCH_DESCRIPTOR,
  ROUTE_DESCRIPTORS,
  JUNCTION_DESCRIPTORS,
  ROUTE_GRAPH,
  chunkIdForZ,
  isBranchChunk,
  isInBranchSpan,
  branchOffset,
  branchOffsetDeriv,
  branchOffsetSecondDeriv,
  sampleC1AtZ,
  sampleBranchAtZ,
  sampleBranchByU,
  getRouteById,
  getRoutesForChunk,
  projectOntoC1,
  projectOntoBranch,
  isInTownBranchReservedEnvelope,
  doesBoxOverlapBranchEnvelope,
  evaluateFootprintAtWorld,
  selectRouteCandidate,
} from './docs/town-route-graph.js';

let passed = 0;
function test(name, fn) {
  fn();
  passed++;
  console.log(`PASS ${name}`);
}

const approx = (a, b, eps, msg) =>
  assert.ok(Math.abs(a - b) <= eps, `${msg || 'approx failed'}: got ${a}, expected ${b} (diff ${Math.abs(a - b)} > ${eps})`);

// 1. Immutability, IDs, SI widths, Stage 2a safety flags.
test('immutable descriptors and stage2a disabled flags', () => {
  assert.equal(TOWN_ROUTE_STAGE, 'stage2a-foundation-only');
  assert.ok(Object.isFrozen(ROUTE_GRAPH));
  assert.ok(Object.isFrozen(ROUTE_DESCRIPTORS));
  assert.ok(Object.isFrozen(JUNCTION_DESCRIPTORS));
  assert.ok(Object.isFrozen(C1_ROUTE_DESCRIPTOR));
  assert.ok(Object.isFrozen(TOWN_BRANCH_DESCRIPTOR));
  assert.ok(Object.isFrozen(C1_ROUTE_DESCRIPTOR.laneOffsets));
  assert.ok(Object.isFrozen(TOWN_BRANCH_DESCRIPTOR.relevantChunks));
  assert.ok(Object.isFrozen(SOUTH_JUNCTION));
  assert.ok(Object.isFrozen(NORTH_JUNCTION));

  assert.equal(C1_ROUTE_DESCRIPTOR.id, C1_ID);
  assert.equal(C1_ROUTE_DESCRIPTOR.enabled, true);
  assert.equal(C1_ROUTE_DESCRIPTOR.drivableInCurrentBuild, true);
  assert.equal(C1_ROUTE_DESCRIPTOR.halfWidth, 7.5);
  assert.equal(C1_ROUTE_DESCRIPTOR.width, 15.0);
  assert.equal(C1_ROUTE_DESCRIPTOR.rightLaneOffset, 5.25);

  assert.equal(TOWN_BRANCH_DESCRIPTOR.id, BRANCH_ID);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.parentRouteId, C1_ID);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.chunkId, -20);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.enabled, false);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.drivableInCurrentBuild, false);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.collisionResolved, false);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.terrainFlattened, false);
  assert.equal(TOWN_BRANCH_DESCRIPTOR.buildingsAdjusted, false);
  assert.equal(ROUTE_GRAPH.branchEnabled, false);
  assert.equal(ROUTE_GRAPH.collisionResolved, false);
  assert.equal(ROUTE_GRAPH.terrainFlattened, false);

  assert.equal(getRouteById(C1_ID), C1_ROUTE_DESCRIPTOR);
  assert.equal(getRouteById(BRANCH_ID), TOWN_BRANCH_DESCRIPTOR);
  assert.equal(getRouteById('nonexistent'), null);
});

// 2. Finite chunk -20 confinement and zero duplicate branches outside region.
test('finite chunk -20 bounds and per-chunk relevance', () => {
  assert.equal(TOWN_BRANCH_CHUNK_ID, -20);
  assert.equal(TOWN_BRANCH_CHUNK_Z_MIN, -3840);
  assert.equal(TOWN_BRANCH_CHUNK_Z_MAX, -3648);
  assert.ok(BRANCH_Z_END > TOWN_BRANCH_CHUNK_Z_MIN);
  assert.ok(BRANCH_Z_START < TOWN_BRANCH_CHUNK_Z_MAX);
  assert.ok(BRANCH_RESERVE_Z_MIN > TOWN_BRANCH_CHUNK_Z_MIN);
  assert.ok(BRANCH_RESERVE_Z_MAX < TOWN_BRANCH_CHUNK_Z_MAX);
  assert.equal(chunkIdForZ(BRANCH_MID_Z), -20);
  assert.equal(isBranchChunk(-20), true);
  assert.equal(isBranchChunk(-21), false);
  assert.equal(isBranchChunk(-19), false);

  for (let cid = -25; cid <= -15; cid++) {
    const routes = getRoutesForChunk(cid);
    assert.ok(Object.isFrozen(routes));
    if (cid === -20) {
      assert.equal(routes.length, 2);
      assert.equal(routes[0].id, C1_ID);
      assert.equal(routes[1].id, BRANCH_ID);
    } else {
      assert.equal(routes.length, 1);
      assert.equal(routes[0].id, C1_ID);
    }
  }
  assert.equal(getRoutesForChunk(NaN).length, 0);
  assert.equal(getRoutesForChunk(-20.5).length, 0);

  assert.equal(isInBranchSpan(BRANCH_Z_START), true);
  assert.equal(isInBranchSpan(BRANCH_Z_END), true);
  assert.equal(isInBranchSpan(BRANCH_Z_START + 0.01), false);
  assert.equal(isInBranchSpan(BRANCH_Z_END - 0.01), false);
  assert.equal(sampleBranchAtZ(BRANCH_Z_START + 1), null);
  assert.equal(sampleBranchAtZ(BRANCH_Z_END - 1), null);
  assert.equal(branchOffset(BRANCH_Z_START + 1), null);
  assert.equal(branchOffset(BRANCH_Z_END - 1), null);
  assert.equal(branchOffsetDeriv(BRANCH_Z_START + 1), null);
  assert.equal(branchOffsetSecondDeriv(BRANCH_Z_END - 1), null);
  assert.equal(sampleBranchByU(-0.01), null);
  assert.equal(sampleBranchByU(1.01), null);
  assert.equal(sampleBranchAtZ(NaN), null);
});

// 3. Exact endpoint position and tangent identity with C1 right lane.
test('exact endpoint and tangent identity with C1 right lane', () => {
  for (const [label, z, junc] of [
    ['south', BRANCH_Z_START, SOUTH_JUNCTION],
    ['north', BRANCH_Z_END, NORTH_JUNCTION],
  ]) {
    const br = sampleBranchAtZ(z);
    const c1 = sampleC1AtZ(z, C1_RIGHT_LANE_OFFSET);
    assert.ok(br && c1);
    approx(br.offset, C1_RIGHT_LANE_OFFSET, 1e-12, `${label} offset`);
    approx(br.x, c1.x, 1e-12, `${label} x`);
    approx(br.y, c1.y, 1e-12, `${label} y`);
    approx(br.z, c1.z, 1e-12, `${label} z`);
    approx(br.offsetDeriv, 0, 1e-12, `${label} do/dz`);
    approx(br.dxDz, c1.dxDz, 1e-12, `${label} dx/dz`);
    approx(br.dyDz, c1.dyDz, 1e-12, `${label} dy/dz`);
    approx(br.heading, c1.heading, 1e-12, `${label} heading`);
    approx(br.tangentX, c1.tangentX, 1e-12, `${label} tangentX`);
    approx(br.tangentZ, c1.tangentZ, 1e-12, `${label} tangentZ`);
    approx(junc.x, c1.x, 1e-12, `${label} junction x`);
    approx(junc.y, c1.y, 1e-12, `${label} junction y`);
    approx(junc.heading, c1.heading, 1e-12, `${label} junction heading`);
    assert.equal(junc.enabled, false);
  }
});

// 4. Peak inland offset, analytic derivatives, plausible curvature & grade.
test('peak offset, derivative consistency, plausible curvature and grade', () => {
  const mid = sampleBranchAtZ(BRANCH_MID_Z);
  approx(mid.u, 0.5, 1e-12, 'mid u');
  approx(mid.offset, BRANCH_PEAK_OFFSET, 1e-12, 'peak offset');
  approx(mid.offsetDeriv, 0, 1e-12, 'peak offsetDeriv');
  assert.ok(mid.offsetSecondDeriv < 0, 'peak must be a local maximum');

  const h = 1e-3;
  let maxAbsOffsetDeriv = 0;
  let maxAbsCurvature = 0;
  let minRadius = Infinity;
  let maxAbsGrade = 0;
  let prevO = -Infinity;

  for (let i = 0; i <= 168; i++) {
    const z = BRANCH_Z_START - i;
    const s = sampleBranchAtZ(z);
    assert.ok(s);
    assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y) && Number.isFinite(s.heading));
    assert.ok(s.offset >= C1_RIGHT_LANE_OFFSET - 1e-12 && s.offset <= BRANCH_PEAK_OFFSET + 1e-12);

    maxAbsOffsetDeriv = Math.max(maxAbsOffsetDeriv, Math.abs(s.offsetDeriv));
    maxAbsCurvature = Math.max(maxAbsCurvature, Math.abs(s.curvatureXZ));
    minRadius = Math.min(minRadius, s.radiusXZ);
    maxAbsGrade = Math.max(maxAbsGrade, s.absGrade);

    if (i > 0 && i < 168) {
      const sPlus = sampleBranchAtZ(z + h);
      const sMinus = sampleBranchAtZ(z - h);
      const fdO1 = (sPlus.offset - sMinus.offset) / (2 * h);
      const fdO2 = (sPlus.offsetDeriv - sMinus.offsetDeriv) / (2 * h);
      const fdX1 = (sPlus.x - sMinus.x) / (2 * h);
      const fdY1 = (sPlus.y - sMinus.y) / (2 * h);
      approx(s.offsetDeriv, fdO1, 1e-6, `do/dz at z=${z}`);
      approx(s.offsetSecondDeriv, fdO2, 1e-6, `d2o/dz2 at z=${z}`);
      approx(s.dxDz, fdX1, 1e-6, `dx/dz at z=${z}`);
      approx(s.dyDz, fdY1, 1e-6, `dy/dz at z=${z}`);
    }
    if (i <= 84) assert.ok(s.offset >= prevO - 1e-12, 'first half monotonically climbs inland');
    prevO = s.offset;
  }

  assert.ok(maxAbsOffsetDeriv > 0.35 && maxAbsOffsetDeriv < 0.50, `unexpected max |do/dz|: ${maxAbsOffsetDeriv}`);
  assert.ok(maxAbsCurvature < 0.025, `excessive curvature: ${maxAbsCurvature}`);
  assert.ok(minRadius > 40, `tight curve radius: ${minRadius} m`);
  assert.ok(maxAbsGrade <= 0.044, `grade exceeds C1 envelope: ${maxAbsGrade}`);
});

// 5. Lateral SI widths and clearance between C1 and branch at peak.
test('lateral SI dimensions and corridor ordering', () => {
  assert.equal(C1_HALF_WIDTH, 7.5);
  assert.equal(C1_WIDTH, 15.0);
  assert.ok(BRANCH_ASPHALT_HALF_WIDTH < BRANCH_CORRIDOR_HALF_WIDTH);
  assert.ok(BRANCH_CORRIDOR_HALF_WIDTH < BRANCH_RESERVED_HALF_WIDTH);
  assert.equal(BRANCH_ASPHALT_HALF_WIDTH * 2, 6.5);
  assert.equal(BRANCH_CORRIDOR_HALF_WIDTH * 2, 8.0);
  assert.equal(BRANCH_RESERVED_HALF_WIDTH * 2, 11.0);
  assert.equal(BRANCH_SPAN_Z, 168);

  const innerPeakAsphalt = BRANCH_PEAK_OFFSET - BRANCH_ASPHALT_HALF_WIDTH;
  assert.ok(innerPeakAsphalt > C1_HALF_WIDTH + 15, 'branch must clear C1 by >15 m at peak');
});

// 6. Closest-point projection near corners, interior, signed side, and explicit failures.
test('closest-point projection near corners, signed side and explicit failures', () => {
  // Exact failure on non-finite and out-of-span inputs
  assert.equal(projectOntoBranch(NaN, -3744).ok, false);
  assert.equal(projectOntoBranch(roadX(-3744) + 200, -3744).ok, false); // far in x / distance-exceeded
  assert.equal(projectOntoBranch(roadX(-1000) + 5.25, -1000).reason, 'outside-branch-span');
  assert.equal(projectOntoC1(Infinity, 0).ok, false);
  assert.equal(projectOntoC1(roadX(0) + 30, 0, { maxDistance: 10 }).reason, 'distance-exceeded');

  // Near south & north junction corners (slightly past endpoint along z)
  const nearSouth = projectOntoBranch(SOUTH_JUNCTION.x, BRANCH_Z_START + 4, { maxDistance: 20 });
  assert.equal(nearSouth.ok, true);
  assert.equal(nearSouth.atEndpoint, true);
  approx(nearSouth.z, BRANCH_Z_START, 1e-6, 'south corner clamps to endpoint');
  approx(nearSouth.distance, 4, 0.25, 'south corner distance');
  assert.ok(nearSouth.sampleCount <= 49, 'bounded sample count');

  const nearNorth = projectOntoBranch(NORTH_JUNCTION.x, BRANCH_Z_END - 4, { maxDistance: 20 });
  assert.equal(nearNorth.ok, true);
  assert.equal(nearNorth.atEndpoint, true);
  approx(nearNorth.z, BRANCH_Z_END, 1e-6, 'north corner clamps to endpoint');
  approx(nearNorth.distance, 4, 0.25, 'north corner distance');

  // Signed side at peak (normal points inland/right +o)
  const mid = sampleBranchAtZ(BRANCH_MID_Z);
  const rightPt = projectOntoBranch(mid.x + mid.normalX * 2.5, mid.z + mid.normalZ * 2.5);
  const leftPt = projectOntoBranch(mid.x - mid.normalX * 2.5, mid.z - mid.normalZ * 2.5);
  assert.equal(rightPt.ok, true);
  assert.equal(leftPt.ok, true);
  approx(rightPt.distance, 2.5, 1e-2, 'right side distance');
  approx(leftPt.distance, 2.5, 1e-2, 'left side distance');
  assert.ok(rightPt.signedSide > 2.4, 'right side must be positive');
  assert.ok(leftPt.signedSide < -2.4, 'left side must be negative');

  // Bounded sample count even with huge searchRadius
  const bounded = projectOntoBranch(mid.x, mid.z, { searchRadius: 9999 });
  assert.equal(bounded.ok, true);
  assert.ok(bounded.sampleCount <= 49, 'sample count strictly bounded');
});

// 7. Footprint union vs current safe drivable public region and overlap ambiguity.
test('footprint union distinct from current safe drivable region', () => {
  // On C1 away from branch
  const c1Only = evaluateFootprintAtWorld(roadX(-3500) + 1.75, -3500);
  assert.equal(c1Only.inC1GeometricFootprint, true);
  assert.equal(c1Only.inBranchGeometricCorridor, false);
  assert.equal(c1Only.inGeometricUnion, true);
  assert.equal(c1Only.inOverlapZone, false);
  assert.equal(c1Only.ambiguous, false);
  assert.equal(c1Only.safeDrivableInCurrentBuild, true);
  assert.equal(c1Only.branchEnabled, false);

  // On branch peak: inside geometric footprint union, NOT safe/enabled in current build!
  const mid = sampleBranchAtZ(BRANCH_MID_Z);
  const onBranch = evaluateFootprintAtWorld(mid.x, mid.z);
  assert.equal(onBranch.inC1GeometricFootprint, false);
  assert.equal(onBranch.inBranchGeometricAsphalt, true);
  assert.equal(onBranch.inBranchGeometricCorridor, true);
  assert.equal(onBranch.inBranchReservedEnvelope, true);
  assert.equal(onBranch.inGeometricUnion, true);
  assert.equal(onBranch.inOverlapZone, false);
  assert.equal(onBranch.safeDrivableInCurrentBuild, false);
  assert.equal(onBranch.drivableSurfaceReason, 'stage2a-branch-not-enabled');
  assert.equal(onBranch.branchEnabled, false);
  assert.equal(onBranch.collisionResolved, false);
  assert.equal(onBranch.terrainFlattened, false);

  // At south & north junctions: overlap/ambiguity detected
  const atSouth = evaluateFootprintAtWorld(SOUTH_JUNCTION.x, SOUTH_JUNCTION.z);
  assert.equal(atSouth.inOverlapZone, true);
  assert.equal(atSouth.ambiguous, true);
  assert.equal(atSouth.matchingRoutes.length, 2);
  assert.equal(atSouth.safeDrivableInCurrentBuild, true); // on C1

  const atNorth = evaluateFootprintAtWorld(NORTH_JUNCTION.x, NORTH_JUNCTION.z);
  assert.equal(atNorth.inOverlapZone, true);
  assert.equal(atNorth.ambiguous, true);
  assert.equal(atNorth.matchingRoutes.length, 2);
});

// 8. Both headings / either direction and stable heading-hysteresis selection.
test('bidirectional heading alignment and hysteresis stability', () => {
  const mid = sampleBranchAtZ(BRANCH_MID_Z);
  // Northbound (-Z)
  const northSel = selectRouteCandidate(mid.x, mid.z, mid.heading, null);
  assert.equal(northSel.ok, true);
  assert.equal(northSel.selectedRouteId, BRANCH_ID);
  assert.equal(northSel.activeBuildSafeRouteId, C1_ID);
  assert.equal(northSel.branchEnabled, false);
  assert.equal(northSel.travelDirection, 'forward');
  approx(northSel.alignment, 1.0, 1e-6, 'northbound alignment');

  // Southbound (+Z, opposite heading)
  const southSel = selectRouteCandidate(mid.x, mid.z, mid.heading + Math.PI, null);
  assert.equal(southSel.ok, true);
  assert.equal(southSel.selectedRouteId, BRANCH_ID);
  assert.equal(southSel.activeBuildSafeRouteId, C1_ID);
  assert.equal(southSel.travelDirection, 'reverse');
  approx(southSel.alignment, 1.0, 1e-6, 'southbound alignment');

  // Hysteresis stability at south junction: keeps previousRouteId when close/tied
  const keepC1 = selectRouteCandidate(SOUTH_JUNCTION.x, SOUTH_JUNCTION.z, SOUTH_JUNCTION.heading, C1_ID);
  assert.equal(keepC1.selectedRouteId, C1_ID);
  assert.equal(keepC1.switched, false);

  const keepBranch = selectRouteCandidate(SOUTH_JUNCTION.x, SOUTH_JUNCTION.z, SOUTH_JUNCTION.heading, BRANCH_ID);
  assert.equal(keepBranch.selectedRouteId, BRANCH_ID);
  assert.equal(keepBranch.switched, false);

  // Outside chunk -20: strictly 1 candidate (c1-main)
  const outside = selectRouteCandidate(roadX(-3900) + 5.25, -3900, Math.atan(roadSlope(-3900)), BRANCH_ID);
  assert.equal(outside.candidateCount, 1);
  assert.equal(outside.selectedRouteId, C1_ID);
});

// 9. Deterministic reserved envelope for future building placement.
test('deterministic reserved envelope matching town layout coordinates', () => {
  assert.equal(isInTownBranchReservedEnvelope(BRANCH_PEAK_OFFSET, BRANCH_MID_Z), true);
  assert.equal(isInTownBranchReservedEnvelope(BRANCH_PEAK_OFFSET + BRANCH_RESERVED_HALF_WIDTH - 0.1, BRANCH_MID_Z), true);
  assert.equal(isInTownBranchReservedEnvelope(BRANCH_PEAK_OFFSET + BRANCH_RESERVED_HALF_WIDTH + 0.1, BRANCH_MID_Z), false);
  assert.equal(isInTownBranchReservedEnvelope(BRANCH_PEAK_OFFSET, TOWN_BRANCH_CHUNK_Z_MIN), false);
  assert.equal(isInTownBranchReservedEnvelope(BRANCH_PEAK_OFFSET, TOWN_BRANCH_CHUNK_Z_MAX), false);
  assert.equal(isInTownBranchReservedEnvelope(BRANCH_PEAK_OFFSET, -3920), false); // chunk -21 untouched

  // Box overlap check matches deterministic envelope
  assert.equal(doesBoxOverlapBranchEnvelope(25.95, 32.05, -3760, -3728), true);
  assert.equal(doesBoxOverlapBranchEnvelope(25.95, 32.05, -3930, -3900), false);
  assert.equal(doesBoxOverlapBranchEnvelope(40, 48, -3760, -3728), false);
  assert.equal(doesBoxOverlapBranchEnvelope(NaN, 30, -3760, -3728), false);

  // Determinism check across repeated calls
  const a = isInTownBranchReservedEnvelope(26.5, -3730, 0.5);
  const b = isInTownBranchReservedEnvelope(26.5, -3730, 0.5);
  assert.equal(a, b);
});

// 10. Existing global C1 route completely unaffected.
test('existing global C1 route exact match across coast and town chunks', () => {
  for (const z of [0, -96, -1000, -3648, -3660, -3744, -3828, -3840, -3924, -4032, -4224]) {
    const s = sampleC1AtZ(z);
    approx(s.x, roadX(z), 1e-12, `C1 x at z=${z}`);
    approx(s.y, roadY(z), 1e-12, `C1 y at z=${z}`);
    approx(s.dxDz, roadSlope(z), 1e-12, `C1 dx/dz at z=${z}`);
    approx(s.dyDz, roadGrade(z), 1e-12, `C1 dy/dz at z=${z}`);
    approx(s.metric, roadMetric(z), 1e-12, `C1 metric at z=${z}`);
    approx(s.heading, Math.atan(roadSlope(z)), 1e-12, `C1 heading at z=${z}`);
  }
});

console.log(`\nALL ${passed} TESTS PASSED`);
