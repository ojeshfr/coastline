// Pure mathematical foundation for Coastline Stage 2a connected town routes.
// Zero Three.js / DOM / network dependencies. All lengths in metres, angles in radians.
//
// IMPORTANT — STAGE 2a FOUNDATION ONLY:
// - The town-20 service street branch is NOT enabled for gameplay, rendering,
//   physics, AI, or navigation in this build (enabled: false).
// - Terrain is NOT flattened along this branch yet (terrainFlattened: false).
// - Existing coastal-town buildings/lamps/trees/collisions are NOT adjusted yet
//   (buildingsAdjusted: false, collisionResolved: false).
// - Global C1 roadX/roadY/roadSlope/roadGrade remain exact and unmodified.
import { roadX, roadSlope, roadY, roadGrade, roadMetric } from './road.js';

export const TOWN_ROUTE_STAGE = 'stage2a-foundation-only';
export const CHUNK_LENGTH = 192;
export const TOWN_BRANCH_CHUNK_ID = -20;
export const TOWN_BRANCH_CHUNK_Z_MIN = TOWN_BRANCH_CHUNK_ID * CHUNK_LENGTH;       // -3840
export const TOWN_BRANCH_CHUNK_Z_MAX = (TOWN_BRANCH_CHUNK_ID + 1) * CHUNK_LENGTH; // -3648

export const C1_ID = 'c1-main';
export const C1_HALF_WIDTH = 7.5;
export const C1_WIDTH = C1_HALF_WIDTH * 2;
export const C1_LANE_WIDTH = 3.5;
export const C1_LANE_OFFSETS = Object.freeze([-5.25, -1.75, 1.75, 5.25]);
// Exact match with traffic.js LANES[3] (outermost inland northbound lane).
export const C1_RIGHT_LANE_OFFSET = 5.25;

export const BRANCH_ID = 'town-20-service-street';
export const BRANCH_Z_START = -3660; // South connection (u = 0), 12 m inside chunk -20
export const BRANCH_Z_END = -3828;   // North connection (u = 1), 12 m inside chunk -20
export const BRANCH_SPAN_Z = BRANCH_Z_START - BRANCH_Z_END; // 168 m
export const BRANCH_MID_Z = (BRANCH_Z_START + BRANCH_Z_END) * 0.5; // -3744 m
export const BRANCH_START_OFFSET = C1_RIGHT_LANE_OFFSET; // 5.25 m
export const BRANCH_END_OFFSET = C1_RIGHT_LANE_OFFSET;   // 5.25 m
export const BRANCH_PEAK_OFFSET = 28.0; // inland peak at z = -3744 m
export const BRANCH_OFFSET_AMPLITUDE = BRANCH_PEAK_OFFSET - C1_RIGHT_LANE_OFFSET; // 22.75 m

// SI corridor widths (metres) for the local service street.
export const BRANCH_ASPHALT_HALF_WIDTH = 3.25;   // 6.5 m two-lane paved width
export const BRANCH_SHOULDER_WIDTH = 0.75;       // 0.75 m curb/verge each side
export const BRANCH_CORRIDOR_HALF_WIDTH = BRANCH_ASPHALT_HALF_WIDTH + BRANCH_SHOULDER_WIDTH; // 4.0 m
export const BRANCH_RESERVE_SIDE_PAD = 1.5;      // 1.5 m setback outside corridor for future facades
export const BRANCH_RESERVED_HALF_WIDTH = BRANCH_CORRIDOR_HALF_WIDTH + BRANCH_RESERVE_SIDE_PAD; // 5.5 m
export const BRANCH_RESERVE_LONG_PAD = 6.0;      // stays strictly inside [-3840, -3648]
export const BRANCH_RESERVE_Z_MIN = BRANCH_Z_END - BRANCH_RESERVE_LONG_PAD;     // -3834
export const BRANCH_RESERVE_Z_MAX = BRANCH_Z_START + BRANCH_RESERVE_LONG_PAD;   // -3654

const MAX_COARSE_SAMPLES = 48;
const REFINE_ITERS = 10;
const DEFAULT_C1_SEARCH_RADIUS = 24;
const MAX_C1_SEARCH_RADIUS = 120;
const DEFAULT_BRANCH_SEARCH_RADIUS = 32;
const DEFAULT_BRANCH_MAX_DISTANCE = 25;
const TWO_PI = Math.PI * 2;
const PHI_INV = (Math.sqrt(5) - 1) * 0.5;

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

// Analytic derivative of docs/road.js roadSlope(z) (dx/dz).
function roadSlopeDeriv(z) {
  return -(25 / (158 * 158)) * Math.sin(z / 158)
    - (10 / (73 * 73)) * Math.sin(z / 73)
    - (65 / (530 * 530)) * Math.sin(z / 530);
}

export function chunkIdForZ(z) {
  if (!Number.isFinite(z)) return null;
  return Math.floor(z / CHUNK_LENGTH);
}

export function isBranchChunk(chunkId) {
  return chunkId === TOWN_BRANCH_CHUNK_ID;
}

export function isInBranchSpan(z, pad = 0) {
  if (!Number.isFinite(z) || !Number.isFinite(pad)) return false;
  const p = Math.max(0, pad);
  return z >= BRANCH_Z_END - p && z <= BRANCH_Z_START + p;
}

// Raised-cosine lateral offset relative to C1 centerline:
// o(u) = o0 + (A/2) * (1 - cos(2*pi*u)), where u = (zStart - z) / spanZ in [0, 1].
// Exact endpoint values (5.25 m) and zero endpoint first derivatives (tangent match),
// smooth inland peak (28.0 m) at u = 0.5 (z = -3744 m), low peak curvature (~0.016 m^-1).
export function branchOffset(z) {
  if (!isInBranchSpan(z, 0)) return null;
  const u = (BRANCH_Z_START - z) / BRANCH_SPAN_Z;
  return BRANCH_START_OFFSET + BRANCH_OFFSET_AMPLITUDE * 0.5 * (1 - Math.cos(TWO_PI * u));
}

export function branchOffsetDeriv(z) {
  if (!isInBranchSpan(z, 0)) return null;
  const u = (BRANCH_Z_START - z) / BRANCH_SPAN_Z;
  return -(Math.PI * BRANCH_OFFSET_AMPLITUDE / BRANCH_SPAN_Z) * Math.sin(TWO_PI * u);
}

export function branchOffsetSecondDeriv(z) {
  if (!isInBranchSpan(z, 0)) return null;
  const u = (BRANCH_Z_START - z) / BRANCH_SPAN_Z;
  return (2 * Math.PI * Math.PI * BRANCH_OFFSET_AMPLITUDE / (BRANCH_SPAN_Z * BRANCH_SPAN_Z)) * Math.cos(TWO_PI * u);
}

export function sampleC1AtZ(z, offset = 0) {
  if (!Number.isFinite(z) || !Number.isFinite(offset)) return null;
  const rx = roadX(z);
  const ry = roadY(z);
  const dxDz = roadSlope(z);
  const dxDz2 = roadSlopeDeriv(z);
  const dyDz = roadGrade(z);
  const horizMetric = Math.hypot(1, dxDz);
  const metric = roadMetric(z);
  const tangentX = -dxDz / horizMetric;
  const tangentZ = -1 / horizMetric;
  const tangent3X = -dxDz / metric;
  const tangent3Y = -dyDz / metric;
  const tangent3Z = -1 / metric;
  const normalX = 1 / horizMetric;
  const normalZ = -dxDz / horizMetric;
  const curvatureXZ = dxDz2 / (horizMetric * horizMetric * horizMetric);
  return Object.freeze({
    routeId: C1_ID,
    u: null,
    z,
    x: rx + offset,
    y: ry,
    offset,
    offsetDeriv: 0,
    offsetSecondDeriv: 0,
    dxDz,
    dxDz2,
    dyDz,
    heading: Math.atan(dxDz),
    tangentX,
    tangentZ,
    tangent3X,
    tangent3Y,
    tangent3Z,
    normalX,
    normalZ,
    gradeDz: dyDz,
    grade: -dyDz / horizMetric,
    absGrade: Math.abs(dyDz) / horizMetric,
    horizMetric,
    metric,
    curvatureXZ,
    radiusXZ: Math.abs(curvatureXZ) > 1e-12 ? 1 / Math.abs(curvatureXZ) : Infinity,
    width: C1_WIDTH,
    asphaltHalfWidth: C1_HALF_WIDTH,
    corridorHalfWidth: C1_HALF_WIDTH,
    reservedHalfWidth: C1_HALF_WIDTH,
  });
}

export function sampleBranchAtZ(z) {
  if (!isInBranchSpan(z, 0)) return null;
  const u = (BRANCH_Z_START - z) / BRANCH_SPAN_Z;
  const o = BRANCH_START_OFFSET + BRANCH_OFFSET_AMPLITUDE * 0.5 * (1 - Math.cos(TWO_PI * u));
  const o1 = -(Math.PI * BRANCH_OFFSET_AMPLITUDE / BRANCH_SPAN_Z) * Math.sin(TWO_PI * u);
  const o2 = (2 * Math.PI * Math.PI * BRANCH_OFFSET_AMPLITUDE / (BRANCH_SPAN_Z * BRANCH_SPAN_Z)) * Math.cos(TWO_PI * u);
  const rx = roadX(z);
  const ry = roadY(z);
  const dxDz = roadSlope(z) + o1;
  const dxDz2 = roadSlopeDeriv(z) + o2;
  const dyDz = roadGrade(z);
  const horizMetric = Math.hypot(1, dxDz);
  const metric = Math.hypot(1, dxDz, dyDz);
  const tangentX = -dxDz / horizMetric;
  const tangentZ = -1 / horizMetric;
  const tangent3X = -dxDz / metric;
  const tangent3Y = -dyDz / metric;
  const tangent3Z = -1 / metric;
  const normalX = 1 / horizMetric;
  const normalZ = -dxDz / horizMetric;
  const curvatureXZ = dxDz2 / (horizMetric * horizMetric * horizMetric);
  return Object.freeze({
    routeId: BRANCH_ID,
    u,
    z,
    x: rx + o,
    y: ry,
    offset: o,
    offsetDeriv: o1,
    offsetSecondDeriv: o2,
    dxDz,
    dxDz2,
    dyDz,
    heading: Math.atan(dxDz),
    tangentX,
    tangentZ,
    tangent3X,
    tangent3Y,
    tangent3Z,
    normalX,
    normalZ,
    gradeDz: dyDz,
    grade: -dyDz / horizMetric,
    absGrade: Math.abs(dyDz) / horizMetric,
    horizMetric,
    metric,
    curvatureXZ,
    radiusXZ: Math.abs(curvatureXZ) > 1e-12 ? 1 / Math.abs(curvatureXZ) : Infinity,
    width: BRANCH_ASPHALT_HALF_WIDTH * 2,
    asphaltHalfWidth: BRANCH_ASPHALT_HALF_WIDTH,
    corridorHalfWidth: BRANCH_CORRIDOR_HALF_WIDTH,
    reservedHalfWidth: BRANCH_RESERVED_HALF_WIDTH,
  });
}

export function sampleBranchByU(u) {
  if (!Number.isFinite(u) || u < 0 || u > 1) return null;
  return sampleBranchAtZ(BRANCH_Z_START - u * BRANCH_SPAN_Z);
}

// Immutable route & junction descriptors.
const SOUTH_SAMPLE = sampleBranchAtZ(BRANCH_Z_START);
const NORTH_SAMPLE = sampleBranchAtZ(BRANCH_Z_END);

export const SOUTH_JUNCTION = Object.freeze({
  id: 'town-20-junction-south',
  routeId: BRANCH_ID,
  parentRouteId: C1_ID,
  chunkId: TOWN_BRANCH_CHUNK_ID,
  role: 'south-connection',
  u: 0,
  z: SOUTH_SAMPLE.z,
  x: SOUTH_SAMPLE.x,
  y: SOUTH_SAMPLE.y,
  offset: SOUTH_SAMPLE.offset,
  dxDz: SOUTH_SAMPLE.dxDz,
  dyDz: SOUTH_SAMPLE.dyDz,
  heading: SOUTH_SAMPLE.heading,
  enabled: false,
});

export const NORTH_JUNCTION = Object.freeze({
  id: 'town-20-junction-north',
  routeId: BRANCH_ID,
  parentRouteId: C1_ID,
  chunkId: TOWN_BRANCH_CHUNK_ID,
  role: 'north-connection',
  u: 1,
  z: NORTH_SAMPLE.z,
  x: NORTH_SAMPLE.x,
  y: NORTH_SAMPLE.y,
  offset: NORTH_SAMPLE.offset,
  dxDz: NORTH_SAMPLE.dxDz,
  dyDz: NORTH_SAMPLE.dyDz,
  heading: NORTH_SAMPLE.heading,
  enabled: false,
});

export const C1_ROUTE_DESCRIPTOR = Object.freeze({
  id: C1_ID,
  kind: 'highway',
  name: 'C1 Coastal Highway',
  direction: '-z',
  twoWayGeometry: true,
  enabled: true,
  drivableInCurrentBuild: true,
  width: C1_WIDTH,
  halfWidth: C1_HALF_WIDTH,
  asphaltHalfWidth: C1_HALF_WIDTH,
  corridorHalfWidth: C1_HALF_WIDTH,
  reservedHalfWidth: C1_HALF_WIDTH,
  laneWidth: C1_LANE_WIDTH,
  laneCount: C1_LANE_OFFSETS.length,
  laneOffsets: C1_LANE_OFFSETS,
  rightLaneOffset: C1_RIGHT_LANE_OFFSET,
  zMin: -Infinity,
  zMax: Infinity,
});

export const TOWN_BRANCH_DESCRIPTOR = Object.freeze({
  id: BRANCH_ID,
  parentRouteId: C1_ID,
  kind: 'service-street',
  name: 'Town Chunk -20 Service Street (Stage 2a Foundation)',
  chunkId: TOWN_BRANCH_CHUNK_ID,
  relevantChunks: Object.freeze([TOWN_BRANCH_CHUNK_ID]),
  direction: '-z',
  twoWayGeometry: true,
  // Explicitly disabled until Stage 2b+ integrates terrain, buildings, collision & nav.
  enabled: false,
  drivableInCurrentBuild: false,
  collisionResolved: false,
  terrainFlattened: false,
  buildingsAdjusted: false,
  activationState: TOWN_ROUTE_STAGE,
  zStart: BRANCH_Z_START,
  zEnd: BRANCH_Z_END,
  zMin: BRANCH_Z_END,
  zMax: BRANCH_Z_START,
  spanZ: BRANCH_SPAN_Z,
  midZ: BRANCH_MID_Z,
  startOffset: BRANCH_START_OFFSET,
  endOffset: BRANCH_END_OFFSET,
  peakOffset: BRANCH_PEAK_OFFSET,
  width: BRANCH_ASPHALT_HALF_WIDTH * 2,
  halfWidth: BRANCH_ASPHALT_HALF_WIDTH,
  asphaltHalfWidth: BRANCH_ASPHALT_HALF_WIDTH,
  shoulderWidth: BRANCH_SHOULDER_WIDTH,
  corridorHalfWidth: BRANCH_CORRIDOR_HALF_WIDTH,
  reservedHalfWidth: BRANCH_RESERVED_HALF_WIDTH,
  reserveZMin: BRANCH_RESERVE_Z_MIN,
  reserveZMax: BRANCH_RESERVE_Z_MAX,
  junctions: Object.freeze([SOUTH_JUNCTION.id, NORTH_JUNCTION.id]),
});

export const ROUTE_DESCRIPTORS = Object.freeze([C1_ROUTE_DESCRIPTOR, TOWN_BRANCH_DESCRIPTOR]);
export const JUNCTION_DESCRIPTORS = Object.freeze([SOUTH_JUNCTION, NORTH_JUNCTION]);

const CHUNK_ROUTES_BASE = Object.freeze([C1_ROUTE_DESCRIPTOR]);
const CHUNK_ROUTES_TOWN_20 = Object.freeze([C1_ROUTE_DESCRIPTOR, TOWN_BRANCH_DESCRIPTOR]);

export const ROUTE_GRAPH = Object.freeze({
  stage: TOWN_ROUTE_STAGE,
  branchEnabled: false,
  terrainFlattened: false,
  collisionResolved: false,
  buildingsAdjusted: false,
  routes: ROUTE_DESCRIPTORS,
  junctions: JUNCTION_DESCRIPTORS,
  maxCandidatesPerChunk: 2,
});

export function getRouteById(id) {
  if (id === C1_ID) return C1_ROUTE_DESCRIPTOR;
  if (id === BRANCH_ID) return TOWN_BRANCH_DESCRIPTOR;
  return null;
}

// Deterministic per-chunk route relevance. Branch appears ONLY in chunk -20.
export function getRoutesForChunk(chunkId) {
  if (!Number.isInteger(chunkId)) return Object.freeze([]);
  return chunkId === TOWN_BRANCH_CHUNK_ID ? CHUNK_ROUTES_TOWN_20 : CHUNK_ROUTES_BASE;
}

// Distance-bounded golden-section refinement on a closed interval [zLo, zHi].
function refineClosestZ(x, z, zLo, zHi, xAtZ) {
  let a = zLo;
  let b = zHi;
  let c = b - PHI_INV * (b - a);
  let d = a + PHI_INV * (b - a);
  const distSq = zz => {
    const dx = x - xAtZ(zz);
    const dz = z - zz;
    return dx * dx + dz * dz;
  };
  let fc = distSq(c);
  let fd = distSq(d);
  for (let i = 0; i < REFINE_ITERS; i++) {
    if (fc < fd) {
      b = d;
      d = c;
      fd = fc;
      c = b - PHI_INV * (b - a);
      fc = distSq(c);
    } else {
      a = c;
      c = d;
      fc = fd;
      d = a + PHI_INV * (b - a);
      fd = distSq(d);
    }
  }
  const mid = 0.5 * (a + b);
  let bestZ = mid;
  let bestD2 = distSq(mid);
  for (const cand of [zLo, zHi, c, d]) {
    const d2 = distSq(cand);
    if (d2 < bestD2) {
      bestD2 = d2;
      bestZ = cand;
    }
  }
  return { z: bestZ, distSq: bestD2 };
}

function makeSignedSide(x, z, sample) {
  return (x - sample.x) * sample.normalX + (z - sample.z) * sample.normalZ;
}

export function projectOntoC1(x, z, options = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return Object.freeze({ ok: false, reason: 'nonfinite', routeId: C1_ID });
  }
  const searchRadius = Number.isFinite(options.searchRadius)
    ? clamp(options.searchRadius, 1, MAX_C1_SEARCH_RADIUS)
    : DEFAULT_C1_SEARCH_RADIUS;
  const maxDistance = Number.isFinite(options.maxDistance) ? Math.max(0, options.maxDistance) : Infinity;

  const zLo = z - searchRadius;
  const zHi = z + searchRadius;
  const steps = 16;
  const stepZ = (zHi - zLo) / steps;
  let bestIdx = 0;
  let bestD2 = Infinity;
  for (let i = 0; i <= steps; i++) {
    const zz = zLo + i * stepZ;
    const dx = x - roadX(zz);
    const dz = z - zz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  const bLo = Math.max(zLo, zLo + (bestIdx - 1) * stepZ);
  const bHi = Math.min(zHi, zLo + (bestIdx + 1) * stepZ);
  const refined = refineClosestZ(x, z, bLo, bHi, roadX);
  const distance = Math.sqrt(refined.distSq);
  if (distance > maxDistance) {
    return Object.freeze({
      ok: false,
      reason: 'distance-exceeded',
      routeId: C1_ID,
      nearestDistance: distance,
      maxDistance,
      sampleCount: steps + 1,
    });
  }
  const sample = sampleC1AtZ(refined.z, 0);
  const signedSide = makeSignedSide(x, z, sample);
  return Object.freeze({
    ok: true,
    reason: null,
    routeId: C1_ID,
    u: null,
    z: sample.z,
    x: sample.x,
    y: sample.y,
    distance,
    signedSide,
    roadRelativeOffset: x - roadX(z),
    heading: sample.heading,
    tangentX: sample.tangentX,
    tangentZ: sample.tangentZ,
    normalX: sample.normalX,
    normalZ: sample.normalZ,
    atEndpoint: false,
    sampleCount: steps + 1,
  });
}

function branchWorldX(z) {
  const o = branchOffset(z);
  return o === null ? NaN : roadX(z) + o;
}

export function projectOntoBranch(x, z, options = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return Object.freeze({ ok: false, reason: 'nonfinite', routeId: BRANCH_ID });
  }
  const searchRadius = Number.isFinite(options.searchRadius)
    ? clamp(options.searchRadius, 1, BRANCH_SPAN_Z)
    : DEFAULT_BRANCH_SEARCH_RADIUS;
  const maxDistance = Number.isFinite(options.maxDistance)
    ? Math.max(0, options.maxDistance)
    : DEFAULT_BRANCH_MAX_DISTANCE;

  // Bounded fast rejection outside branch z-span +/- searchRadius.
  if (z < BRANCH_Z_END - searchRadius || z > BRANCH_Z_START + searchRadius) {
    return Object.freeze({
      ok: false,
      reason: 'outside-branch-span',
      routeId: BRANCH_ID,
      sampleCount: 0,
    });
  }

  const zLo = Math.max(BRANCH_Z_END, z - searchRadius);
  const zHi = Math.min(BRANCH_Z_START, z + searchRadius);
  if (zHi < zLo) {
    return Object.freeze({
      ok: false,
      reason: 'outside-branch-span',
      routeId: BRANCH_ID,
      sampleCount: 0,
    });
  }

  const steps = Math.min(MAX_COARSE_SAMPLES, Math.max(8, Math.ceil((zHi - zLo) / 4)));
  const stepZ = steps > 0 ? (zHi - zLo) / steps : 0;
  let bestIdx = 0;
  let bestD2 = Infinity;
  for (let i = 0; i <= steps; i++) {
    const zz = i === steps ? zHi : zLo + i * stepZ;
    const bx = branchWorldX(zz);
    const dx = x - bx;
    const dz = z - zz;
    const d2 = dx * dx + dz * dz;
    if (d2 < bestD2) {
      bestD2 = d2;
      bestIdx = i;
    }
  }
  const bLo = Math.max(zLo, zLo + (bestIdx - 1) * stepZ);
  const bHi = Math.min(zHi, zLo + (bestIdx + 1) * stepZ);
  let refined = refineClosestZ(x, z, bLo, bHi, branchWorldX);

  // Explicit endpoint checks prevent missing corner/junction projections.
  for (const epZ of [BRANCH_Z_START, BRANCH_Z_END]) {
    if (epZ >= zLo - 1e-9 && epZ <= zHi + 1e-9) {
      const dx = x - branchWorldX(epZ);
      const dz = z - epZ;
      const d2 = dx * dx + dz * dz;
      if (d2 < refined.distSq) refined = { z: epZ, distSq: d2 };
    }
  }

  const distance = Math.sqrt(refined.distSq);
  if (distance > maxDistance) {
    return Object.freeze({
      ok: false,
      reason: 'distance-exceeded',
      routeId: BRANCH_ID,
      nearestDistance: distance,
      maxDistance,
      sampleCount: steps + 1,
    });
  }

  const sample = sampleBranchAtZ(refined.z);
  const signedSide = makeSignedSide(x, z, sample);
  const atEndpoint = Math.abs(sample.z - BRANCH_Z_START) < 1e-4 || Math.abs(sample.z - BRANCH_Z_END) < 1e-4;
  return Object.freeze({
    ok: true,
    reason: null,
    routeId: BRANCH_ID,
    u: sample.u,
    z: sample.z,
    x: sample.x,
    y: sample.y,
    distance,
    signedSide,
    offset: sample.offset,
    heading: sample.heading,
    tangentX: sample.tangentX,
    tangentZ: sample.tangentZ,
    normalX: sample.normalX,
    normalZ: sample.normalZ,
    atEndpoint,
    sampleCount: steps + 1,
  });
}

// Reserved corridor envelope for future building/lamp/tree placement (Stage 2b+).
// Fast road-relative query matching coastal-town.js isTownReserved(o, z, pad).
export function isInTownBranchReservedEnvelope(o, z, pad = 0) {
  if (!Number.isFinite(o) || !Number.isFinite(z) || !Number.isFinite(pad)) return false;
  const p = Math.max(0, pad);
  if (z < BRANCH_RESERVE_Z_MIN - p || z > BRANCH_RESERVE_Z_MAX + p) return false;
  // Clamp longitudinal evaluation to exact branch span for end-cap protection.
  const zEval = clamp(z, BRANCH_Z_END, BRANCH_Z_START);
  const centerO = branchOffset(zEval);
  if (centerO === null) return false;
  return Math.abs(o - centerO) <= BRANCH_RESERVED_HALF_WIDTH + p;
}

// Check if a road-relative lot AABB [minO, maxO] x [minZ, maxZ] overlaps the reserved
// Stage 2a branch corridor envelope. Deterministic fixed-step check; zero allocations.
export function doesBoxOverlapBranchEnvelope(minO, maxO, minZ, maxZ, pad = 0) {
  if (![minO, maxO, minZ, maxZ, pad].every(Number.isFinite)) return false;
  const p = Math.max(0, pad);
  const loZ = Math.max(minZ, BRANCH_RESERVE_Z_MIN - p);
  const hiZ = Math.min(maxZ, BRANCH_RESERVE_Z_MAX + p);
  if (hiZ < loZ) return false;
  const steps = Math.min(32, Math.max(4, Math.ceil((hiZ - loZ) / 2)));
  const half = BRANCH_RESERVED_HALF_WIDTH + p;
  for (let i = 0; i <= steps; i++) {
    const z = i === steps ? hiZ : loZ + (hiZ - loZ) * (i / steps);
    const zEval = clamp(z, BRANCH_Z_END, BRANCH_Z_START);
    const centerO = branchOffset(zEval);
    if (centerO === null) continue;
    const envLo = centerO - half;
    const envHi = centerO + half;
    if (maxO >= envLo && minO <= envHi) return true;
  }
  return false;
}

// Evaluate finite geometric road footprint union vs current safe drivable public region.
// Explicitly separates geometric overlap/union from current Stage 2a build drivability.
export function evaluateFootprintAtWorld(x, z, options = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) {
    return Object.freeze({
      ok: false,
      reason: 'nonfinite',
      inC1GeometricFootprint: false,
      inBranchGeometricAsphalt: false,
      inBranchGeometricCorridor: false,
      inBranchReservedEnvelope: false,
      inGeometricUnion: false,
      inOverlapZone: false,
      ambiguous: false,
      safeDrivableInCurrentBuild: false,
      drivableSurfaceReason: 'nonfinite',
      branchEnabled: false,
      terrainFlattened: false,
      collisionResolved: false,
      matchingRoutes: Object.freeze([]),
      primaryGeometricRoute: null,
      c1Projection: null,
      branchProjection: null,
    });
  }
  const c1Offset = x - roadX(z);
  const inC1GeometricFootprint = Math.abs(c1Offset) <= C1_HALF_WIDTH;
  const c1Proj = projectOntoC1(x, z, { searchRadius: options.searchRadius ?? DEFAULT_C1_SEARCH_RADIUS });
  const branchProj = projectOntoBranch(x, z, {
    searchRadius: options.branchSearchRadius ?? DEFAULT_BRANCH_SEARCH_RADIUS,
    maxDistance: options.branchMaxDistance ?? (BRANCH_RESERVED_HALF_WIDTH + 6),
  });

  const inBranchGeometricAsphalt = branchProj.ok && branchProj.distance <= BRANCH_ASPHALT_HALF_WIDTH;
  const inBranchGeometricCorridor = branchProj.ok && branchProj.distance <= BRANCH_CORRIDOR_HALF_WIDTH;
  const inBranchReservedEnvelope = isInTownBranchReservedEnvelope(c1Offset, z, 0);
  const inGeometricUnion = inC1GeometricFootprint || inBranchGeometricCorridor;
  const inOverlapZone = inC1GeometricFootprint && inBranchGeometricCorridor;

  const matches = [];
  if (inC1GeometricFootprint) matches.push(C1_ID);
  if (inBranchGeometricCorridor) matches.push(BRANCH_ID);

  let primaryGeometricRoute = null;
  if (matches.length === 1) {
    primaryGeometricRoute = matches[0];
  } else if (matches.length === 2) {
    primaryGeometricRoute = c1Proj.ok && branchProj.ok && branchProj.distance < c1Proj.distance
      ? BRANCH_ID
      : C1_ID;
  }

  let drivableSurfaceReason = 'outside-network';
  if (inC1GeometricFootprint) drivableSurfaceReason = 'c1-existing-drivable';
  else if (inBranchGeometricCorridor) drivableSurfaceReason = 'stage2a-branch-not-enabled';

  return Object.freeze({
    ok: true,
    reason: null,
    inC1GeometricFootprint,
    inBranchGeometricAsphalt,
    inBranchGeometricCorridor,
    inBranchReservedEnvelope,
    inGeometricUnion,
    inOverlapZone,
    ambiguous: inOverlapZone,
    // Current build safety: branch is NOT enabled and terrain/buildings are NOT resolved.
    safeDrivableInCurrentBuild: inC1GeometricFootprint,
    drivableSurfaceReason,
    branchEnabled: false,
    terrainFlattened: false,
    collisionResolved: false,
    matchingRoutes: Object.freeze(matches),
    primaryGeometricRoute,
    signedSideC1: c1Proj.ok ? c1Proj.signedSide : null,
    signedSideBranch: branchProj.ok ? branchProj.signedSide : null,
    c1Projection: c1Proj,
    branchProjection: branchProj,
  });
}

// Stable heading-hysteresis candidate selection supporting both travel headings (either direction).
// Returns deterministic candidate metadata; never activates the Stage 2a branch for gameplay.
export function selectRouteCandidate(x, z, heading, previousRouteId = null, options = {}) {
  if (!Number.isFinite(x) || !Number.isFinite(z) || !Number.isFinite(heading)) {
    return Object.freeze({
      ok: false,
      reason: 'nonfinite',
      selectedRouteId: null,
      activeBuildSafeRouteId: null,
      branchEnabled: false,
      switched: false,
      ambiguous: false,
      candidateCount: 0,
      candidates: Object.freeze([]),
    });
  }

  const stickinessDist = Number.isFinite(options.stickinessDist) ? Math.max(0, options.stickinessDist) : 0.85;
  const stickinessAlign = Number.isFinite(options.stickinessAlign) ? Math.max(0, options.stickinessAlign) : 0.08;
  const maxBranchDistance = Number.isFinite(options.maxBranchDistance) ? Math.max(1, options.maxBranchDistance) : 12.0;
  const minBranchAlignment = Number.isFinite(options.minBranchAlignment) ? clamp(options.minBranchAlignment, 0, 1) : 0.55;

  // Vehicle forward unit vector in Coastline convention (-Z when heading = 0).
  const vx = -Math.sin(heading);
  const vz = -Math.cos(heading);

  const cid = chunkIdForZ(z);
  const routeList = getRoutesForChunk(cid);
  const candidates = [];

  for (let i = 0; i < routeList.length; i++) {
    const desc = routeList[i];
    const proj = desc.id === C1_ID
      ? projectOntoC1(x, z, { searchRadius: DEFAULT_C1_SEARCH_RADIUS })
      : projectOntoBranch(x, z, { searchRadius: DEFAULT_BRANCH_SEARCH_RADIUS, maxDistance: maxBranchDistance });
    if (!proj.ok) continue;

    const rawDot = vx * proj.tangentX + vz * proj.tangentZ;
    // Bidirectional alignment: both north (-Z) and south (+Z) score positively.
    const alignment = Math.abs(rawDot);
    const travelDirection = rawDot >= 0 ? 'forward' : 'reverse';
    const isPrevious = desc.id === previousRouteId;

    // Lower score is better. Strong preference for close distance and tangent alignment,
    // with hysteresis bonus applied to previousRouteId to prevent oscillation.
    const inCorridor=desc.id===C1_ID?Math.abs(x-roadX(z))<=C1_HALF_WIDTH:proj.distance<=BRANCH_CORRIDOR_HALF_WIDTH;
    // Score distance to the usable corridor, not its centreline. Otherwise a
    // car in C1's right lane is incorrectly assigned to the branch at the fork.
    const width=desc.id===C1_ID?C1_HALF_WIDTH:BRANCH_CORRIDOR_HALF_WIDTH;
    const effDist=inCorridor?0:Math.max(0,proj.distance-width);
    const effAlign = Math.min(1, alignment + (isPrevious ? stickinessAlign : 0));
    const eligible = desc.id === C1_ID || (proj.distance <= maxBranchDistance && alignment >= minBranchAlignment);
    const score=effDist+(1-effAlign)*10+(inCorridor?-1:0)-(isPrevious?stickinessDist:0);

    candidates.push(Object.freeze({
      routeId: desc.id,
      eligible,
      distance: proj.distance,
      signedSide: proj.signedSide,
      alignment,
      travelDirection,
      heading: proj.heading,
      u: proj.u,
      z: proj.z,
      x: proj.x,
      isPrevious,
      score,
    }));
  }

  candidates.sort((a, b) => a.score - b.score);
  const eligibleCandidates = candidates.filter(c => c.eligible);
  const chosen = eligibleCandidates[0] || candidates[0] || null;
  const ambiguous = eligibleCandidates.length >= 2
    && Math.abs(eligibleCandidates[0].score - eligibleCandidates[1].score) < 1.25;

  const selectedRouteId = chosen ? chosen.routeId : null;
  const switched = previousRouteId !== null && selectedRouteId !== previousRouteId;

  return Object.freeze({
    ok: chosen !== null,
    reason: chosen ? null : 'no-candidates',
    selectedRouteId,
    // The geometric query alone never authorizes a player route.
    activeBuildSafeRouteId: C1_ID,
    branchEnabled: false,
    switched,
    ambiguous,
    travelDirection: chosen ? chosen.travelDirection : null,
    alignment: chosen ? chosen.alignment : null,
    signedSide: chosen ? chosen.signedSide : null,
    candidateCount: candidates.length,
    candidates: Object.freeze(candidates),
  });
}
