// Pure analytic route sampler for the reserved Ridge Market chunk -24 second spur.
// Zero Three.js / DOM / network dependencies. All lengths in metres, angles in radians.
//
// IMPORTANT — PRIVATE VISUAL STAGE ONLY:
// - Single source of truth for corridor bounds and raised-cosine profile is
//   RIDGE_MARKET_FUTURE_CORRIDOR in ./ridge-market.js (zero duplicated path constants).
// - This module does NOT enable gameplay, drivability, physics, collision, AI, or
//   navigation. Future corridor flags remain strictly false.
import { roadX, roadSlope, roadY, roadGrade, roadMetric } from './road.js';
import { RIDGE_MARKET_FUTURE_CORRIDOR, sampleFutureCorridorOffset } from './ridge-market.js';

export const SPUR_STAGE = 'private-visual-only';
export const C1_ID = 'c1-main';
export const C1_HALF_WIDTH = 7.5;
export const C1_RIGHT_LANE_OFFSET = RIDGE_MARKET_FUTURE_CORRIDOR.startOffset; // 5.25 m

export const SPUR_ID = RIDGE_MARKET_FUTURE_CORRIDOR.id;
export const SPUR_CHUNK_ID = RIDGE_MARKET_FUTURE_CORRIDOR.chunkId; // -24
export const SPUR_Z_START = RIDGE_MARKET_FUTURE_CORRIDOR.zStart;   // -4452 (south, u = 0)
export const SPUR_Z_END = RIDGE_MARKET_FUTURE_CORRIDOR.zEnd;       // -4572 (north, u = 1)
export const SPUR_SPAN_Z = RIDGE_MARKET_FUTURE_CORRIDOR.spanZ;     // 120 m
export const SPUR_MID_Z = RIDGE_MARKET_FUTURE_CORRIDOR.midZ;       // -4512 m
export const SPUR_START_OFFSET = RIDGE_MARKET_FUTURE_CORRIDOR.startOffset; // 5.25 m
export const SPUR_PEAK_OFFSET = RIDGE_MARKET_FUTURE_CORRIDOR.peakOffset;   // 29.5 m
export const SPUR_OFFSET_AMPLITUDE = SPUR_PEAK_OFFSET - SPUR_START_OFFSET; // 24.25 m

// SI cross-section widths (metres), matching existing local service street spec.
export const SPUR_ASPHALT_HALF_WIDTH = 3.25; // 6.5 m paved width
export const SPUR_CORRIDOR_HALF_WIDTH = RIDGE_MARKET_FUTURE_CORRIDOR.corridorHalfWidth; // 4.0 m
export const SPUR_SHOULDER_WIDTH = SPUR_CORRIDOR_HALF_WIDTH - SPUR_ASPHALT_HALF_WIDTH;  // 0.75 m
export const SPUR_RESERVED_HALF_WIDTH = RIDGE_MARKET_FUTURE_CORRIDOR.reservedHalfWidth; // 5.5 m
export const SPUR_RESERVE_Z_MIN = RIDGE_MARKET_FUTURE_CORRIDOR.reserveZMin; // -4577
export const SPUR_RESERVE_Z_MAX = RIDGE_MARKET_FUTURE_CORRIDOR.reserveZMax; // -4447

const TWO_PI = Math.PI * 2;

// Analytic derivative of docs/road.js roadSlope(z) (d2x/dz2).
function roadSlopeDeriv(z) {
  return -(25 / (158 * 158)) * Math.sin(z / 158)
    - (10 / (73 * 73)) * Math.sin(z / 73)
    - (65 / (530 * 530)) * Math.sin(z / 530);
}

export function isSpurChunk(chunkId) {
  return chunkId === SPUR_CHUNK_ID;
}

export function isInSpurSpan(z, pad = 0) {
  if (!Number.isFinite(z) || !Number.isFinite(pad)) return false;
  const p = Math.max(0, pad);
  return z >= SPUR_Z_END - p && z <= SPUR_Z_START + p;
}

// Raised-cosine lateral offset delegated directly to the existing corridor descriptor.
export function spurOffset(z) {
  return sampleFutureCorridorOffset(z);
}

// Exact first derivative do/dz of sampleFutureCorridorOffset(z).
export function spurOffsetDeriv(z) {
  if (!isInSpurSpan(z, 0)) return null;
  const u = (SPUR_Z_START - z) / SPUR_SPAN_Z;
  return -(Math.PI * SPUR_OFFSET_AMPLITUDE / SPUR_SPAN_Z) * Math.sin(TWO_PI * u);
}

// Exact second derivative d2o/dz2 of sampleFutureCorridorOffset(z).
export function spurOffsetSecondDeriv(z) {
  if (!isInSpurSpan(z, 0)) return null;
  const u = (SPUR_Z_START - z) / SPUR_SPAN_Z;
  return (2 * Math.PI * Math.PI * SPUR_OFFSET_AMPLITUDE / (SPUR_SPAN_Z * SPUR_SPAN_Z)) * Math.cos(TWO_PI * u);
}

export function sampleSpurAtZ(z) {
  if (!isInSpurSpan(z, 0)) return null;
  const u = (SPUR_Z_START - z) / SPUR_SPAN_Z;
  const o = sampleFutureCorridorOffset(z);
  const o1 = -(Math.PI * SPUR_OFFSET_AMPLITUDE / SPUR_SPAN_Z) * Math.sin(TWO_PI * u);
  const o2 = (2 * Math.PI * Math.PI * SPUR_OFFSET_AMPLITUDE / (SPUR_SPAN_Z * SPUR_SPAN_Z)) * Math.cos(TWO_PI * u);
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
    routeId: SPUR_ID,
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
    c1Metric: roadMetric(z),
    curvatureXZ,
    radiusXZ: Math.abs(curvatureXZ) > 1e-12 ? 1 / Math.abs(curvatureXZ) : Infinity,
    width: SPUR_ASPHALT_HALF_WIDTH * 2,
    asphaltHalfWidth: SPUR_ASPHALT_HALF_WIDTH,
    corridorHalfWidth: SPUR_CORRIDOR_HALF_WIDTH,
    reservedHalfWidth: SPUR_RESERVED_HALF_WIDTH
  });
}

export function sampleSpurByU(u) {
  if (!Number.isFinite(u) || u < 0 || u > 1) return null;
  return sampleSpurAtZ(SPUR_Z_START - u * SPUR_SPAN_Z);
}

const SOUTH_SAMPLE = sampleSpurAtZ(SPUR_Z_START);
const NORTH_SAMPLE = sampleSpurAtZ(SPUR_Z_END);

export const SPUR_SOUTH_JUNCTION = Object.freeze({
  id: 'ridge-market-24-spur-junction-south',
  routeId: SPUR_ID,
  parentRouteId: C1_ID,
  chunkId: SPUR_CHUNK_ID,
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
  drivableInCurrentBuild: false,
  physicsActivated: false,
  aiEnabled: false
});

export const SPUR_NORTH_JUNCTION = Object.freeze({
  id: 'ridge-market-24-spur-junction-north',
  routeId: SPUR_ID,
  parentRouteId: C1_ID,
  chunkId: SPUR_CHUNK_ID,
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
  drivableInCurrentBuild: false,
  physicsActivated: false,
  aiEnabled: false
});
