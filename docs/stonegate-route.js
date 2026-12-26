// Pure analytic route for the Stonegate hamlet bypass (chunks -36 and -35).
// Stage A1: geometry foundation only. Depends on ./road.js and nothing else:
// no Three.js, DOM, network or world state. Metres and radians.
//
// The centreline is x = roadX(z) + offset(z), y = roadY(z), with a raised-cosine
// offset. Both mouths sit on the C1 inland lane (+5.25 m) with matching position
// and tangent. Curvature is NOT continuous at the mouths.
import { roadX, roadSlope, roadY, roadGrade } from './road.js';

export const STONEGATE_ID = 'stonegate-bypass';
export const STONEGATE_STAGE = 'a1-geometry-foundation';
export const STONEGATE_CHUNK_IDS = Object.freeze([-36, -35]);
export const STONEGATE_SEAM_Z = -6720;
export const STONEGATE_Z_START = -6552; // south mouth, u = 0
export const STONEGATE_Z_END = -6888;   // north mouth, u = 1
export const STONEGATE_SPAN_Z = STONEGATE_Z_START - STONEGATE_Z_END; // 336
export const STONEGATE_START_OFFSET = 5.25;
export const STONEGATE_PEAK_OFFSET = 24;
const AMPLITUDE = STONEGATE_PEAK_OFFSET - STONEGATE_START_OFFSET;

export const STONEGATE_ASPHALT_HALF_WIDTH = 3.25;
export const STONEGATE_SHOULDER_WIDTH = 0.75;
export const STONEGATE_CORRIDOR_HALF_WIDTH = STONEGATE_ASPHALT_HALF_WIDTH + STONEGATE_SHOULDER_WIDTH; // 4.0
export const STONEGATE_PERIMETER_WIDTH = 1.5;
export const STONEGATE_RESERVED_HALF_WIDTH = STONEGATE_CORRIDOR_HALF_WIDTH + STONEGATE_PERIMETER_WIDTH; // 5.5
export const STONEGATE_RESERVE_Z_MIN = STONEGATE_Z_END - 5;   // -6893
export const STONEGATE_RESERVE_Z_MAX = STONEGATE_Z_START + 5; // -6547

const TWO_PI = Math.PI * 2;
const finite = Number.isFinite;

// d2(roadX)/dz2
const roadSlopeDeriv = z => -(25 / (158 * 158)) * Math.sin(z / 158)
  - (10 / (73 * 73)) * Math.sin(z / 73)
  - (65 / (530 * 530)) * Math.sin(z / 530);

const uAt = z => (STONEGATE_Z_START - z) / STONEGATE_SPAN_Z;

export const isStonegateChunk = id => STONEGATE_CHUNK_IDS.includes(id);
export const isInStonegateSpan = z => finite(z) && z >= STONEGATE_Z_END && z <= STONEGATE_Z_START;

// Each of these returns null outside the span.
export function stonegateOffset(z) {
  if (!isInStonegateSpan(z)) return null;
  return STONEGATE_START_OFFSET + AMPLITUDE * 0.5 * (1 - Math.cos(TWO_PI * uAt(z)));
}
export function stonegateOffsetDeriv(z) {
  if (!isInStonegateSpan(z)) return null;
  return -(Math.PI * AMPLITUDE / STONEGATE_SPAN_Z) * Math.sin(TWO_PI * uAt(z));
}
export function stonegateOffsetSecondDeriv(z) {
  if (!isInStonegateSpan(z)) return null;
  return (2 * Math.PI * Math.PI * AMPLITUDE / (STONEGATE_SPAN_Z * STONEGATE_SPAN_Z)) * Math.cos(TWO_PI * uAt(z));
}

export function sampleStonegateAtZ(z) {
  if (!isInStonegateSpan(z)) return null;
  const offset = stonegateOffset(z);
  const offsetDeriv = stonegateOffsetDeriv(z);
  const offsetSecondDeriv = stonegateOffsetSecondDeriv(z);
  const dxDz = roadSlope(z) + offsetDeriv;
  const dxDz2 = roadSlopeDeriv(z) + offsetSecondDeriv;
  const dyDz = roadGrade(z);
  const horizMetric = Math.hypot(1, dxDz);
  const curvatureXZ = dxDz2 / (horizMetric * horizMetric * horizMetric);
  return Object.freeze({
    routeId: STONEGATE_ID,
    u: uAt(z),
    z,
    x: roadX(z) + offset,
    y: roadY(z),
    offset,
    offsetDeriv,
    offsetSecondDeriv,
    dxDz,
    dxDz2,
    dyDz,
    heading: Math.atan(dxDz),
    tangentX: -dxDz / horizMetric,  // travel direction (decreasing z)
    tangentZ: -1 / horizMetric,
    normalX: 1 / horizMetric,       // points inland
    normalZ: -dxDz / horizMetric,
    horizMetric,
    metric: Math.hypot(1, dxDz, dyDz),
    absGrade: Math.abs(dyDz) / horizMetric,
    curvatureXZ,
    radiusXZ: Math.abs(curvatureXZ) > 1e-12 ? 1 / Math.abs(curvatureXZ) : Infinity,
    asphaltHalfWidth: STONEGATE_ASPHALT_HALF_WIDTH,
    shoulderWidth: STONEGATE_SHOULDER_WIDTH,
    reservedHalfWidth: STONEGATE_RESERVED_HALF_WIDTH
  });
}

export function sampleStonegateByU(u) {
  if (!finite(u) || u < 0 || u > 1) return null;
  return sampleStonegateAtZ(u === 1 ? STONEGATE_Z_END : STONEGATE_Z_START - u * STONEGATE_SPAN_Z);
}

// Horizontal (XZ) and 3D centreline lengths by composite Simpson rule.
function integrateLength(includeGrade) {
  const n = 672, h = STONEGATE_SPAN_Z / n;
  let sum = 0;
  for (let i = 0; i <= n; i++) {
    const s = sampleStonegateAtZ(i === n ? STONEGATE_Z_START : STONEGATE_Z_END + h * i);
    const w = i === 0 || i === n ? 1 : (i % 2 ? 4 : 2);
    sum += w * (includeGrade ? s.metric : s.horizMetric);
  }
  return sum * h / 3;
}
export const STONEGATE_ARC_LENGTH_XZ = integrateLength(false);
export const STONEGATE_ARC_LENGTH_3D = integrateLength(true);

// Nearest centreline point in XZ. Coarse 2 m scan, then golden-section refine.
// lateral is signed along the route normal (+ inland). endClamped marks a result
// at either mouth, where lateral alone does not describe the distance.
export function projectStonegate(x, z) {
  if (!finite(x) || !finite(z)) return null;
  const distSq = zz => {
    const dx = roadX(zz) + stonegateOffset(zz) - x, dz = zz - z;
    return dx * dx + dz * dz;
  };
  let best = STONEGATE_Z_END, bestD = distSq(best);
  for (let zz = STONEGATE_Z_END + 2; zz <= STONEGATE_Z_START; zz += 2) {
    const d = distSq(zz);
    if (d < bestD) { best = zz; bestD = d; }
  }
  let lo = Math.max(STONEGATE_Z_END, best - 2), hi = Math.min(STONEGATE_Z_START, best + 2);
  const k = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 48; i++) {
    const a = hi - k * (hi - lo), b = lo + k * (hi - lo);
    if (distSq(a) < distSq(b)) hi = b; else lo = a;
  }
  let pz = (lo + hi) * 0.5;
  // The bracket cannot land exactly on a mouth; snap when the end is as close.
  for (const end of [STONEGATE_Z_END, STONEGATE_Z_START]) if (distSq(end) <= distSq(pz)) pz = end;
  const sample = sampleStonegateAtZ(pz);
  return Object.freeze({
    z: pz,
    u: sample.u,
    distance: Math.hypot(x - sample.x, z - sample.z),
    lateral: (x - sample.x) * sample.normalX + (z - sample.z) * sample.normalZ,
    endClamped: pz === STONEGATE_Z_END || pz === STONEGATE_Z_START,
    sample
  });
}

function junction(role, z) {
  const s = sampleStonegateAtZ(z);
  return Object.freeze({
    id: `${STONEGATE_ID}-junction-${role}`,
    routeId: STONEGATE_ID,
    parentRouteId: 'c1-main',
    role: `${role}-connection`,
    chunkId: role === 'south' ? -35 : -36,
    u: s.u, z, x: s.x, y: s.y,
    offset: s.offset, dxDz: s.dxDz, dyDz: s.dyDz, heading: s.heading,
    enabled: false,
    drivableInCurrentBuild: false,
    physicsActivated: false,
    aiEnabled: false
  });
}
export const STONEGATE_SOUTH_JUNCTION = junction('south', STONEGATE_Z_START);
export const STONEGATE_NORTH_JUNCTION = junction('north', STONEGATE_Z_END);
