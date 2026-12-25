// Visual geometry for the chunk -20 town service street.
// Pure consumer of docs/town-route-graph.js — zero independent path math.
//
// IMPORTANT:
// - This module builds visual road & curb geometry only.
// - It does NOT enable gameplay, drivability, collision, AI, or navigation.
// - Pure route-graph flags (enabled, drivableInCurrentBuild, collisionResolved,
//   terrainFlattened, buildingsAdjusted) remain strictly false.
import { roadX, roadY } from './road.js';
import {
  BRANCH_ID,
  BRANCH_Z_START,
  BRANCH_Z_END,
  BRANCH_SPAN_Z,
  BRANCH_CORRIDOR_HALF_WIDTH,
  BRANCH_RESERVE_Z_MIN,
  BRANCH_RESERVE_Z_MAX,
  C1_HALF_WIDTH,
  TOWN_BRANCH_CHUNK_ID,
  TOWN_BRANCH_DESCRIPTOR,
  SOUTH_JUNCTION,
  NORTH_JUNCTION,
  isBranchChunk,
  branchOffset,
  sampleBranchAtZ
} from './town-route-graph.js';

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

// Shared shelf parameters used identically by High and Low terrain meshes.
// Dropping the shelf 0.06 m under the exact branch roadY lets the paved branch
// surface sit at exact roadY(z) with zero z-fighting and zero step at C1.
export const BRANCH_SHELF_DROP = 0.06;
export const BRANCH_SHELF_FLAT_HALF = BRANCH_CORRIDOR_HALF_WIDTH + 2.5;  // 6.5 m
export const BRANCH_SHELF_OUTER_HALF = BRANCH_CORRIDOR_HALF_WIDTH + 7.5; // 11.5 m
export const BRANCH_SHELF_O_MIN = 8.4;
export const BRANCH_SHELF_O_MAX = 46.0;

// Clean stripe-free asphalt slice inside the existing C1 road atlas (between
// the left white edge line at u=0.032 and left dashed lane line at u=0.267).
export const BRANCH_UV_U0 = 0.08;
export const BRANCH_UV_U1 = 0.22;

// Capped longitudinal sampling counts over the 168 m span.
export const BRANCH_HIGH_SEGMENTS = 42; // 4 m per segment
export const BRANCH_LOW_SEGMENTS = 14;  // 12 m per segment

const CURB_CLEARANCE_OFFSET = C1_HALF_WIDTH + 0.65; // 8.15 m
const CURB_WIDTH = 0.28;
const CURB_HEIGHT = 0.14;
const CURB_SKIRT = 0.16;
const WHITE = [1, 1, 1];

// Smooth blend weight in [0, 1] for the branch corridor shelf inside chunk -20.
// Strictly 0 outside z in (-3834, -3654), outside o in (8.4, 46), and on C1.
export function branchShelfWeight(o, z) {
  if (!Number.isFinite(o) || !Number.isFinite(z)) return 0;
  if (o <= BRANCH_SHELF_O_MIN || o >= BRANCH_SHELF_O_MAX) return 0;
  if (z <= BRANCH_RESERVE_Z_MIN || z >= BRANCH_RESERVE_Z_MAX) return 0;
  const wLong = sm(BRANCH_RESERVE_Z_MIN, BRANCH_Z_END, z) * sm(BRANCH_RESERVE_Z_MAX, BRANCH_Z_START, z);
  if (wLong <= 0) return 0;
  const zEval = clamp(z, BRANCH_Z_END, BRANCH_Z_START);
  const centerO = branchOffset(zEval);
  if (centerO === null) return 0;
  const d = Math.abs(o - centerO);
  if (d >= BRANCH_SHELF_OUTER_HALF) return 0;
  const wLat = 1 - sm(BRANCH_SHELF_FLAT_HALF, BRANCH_SHELF_OUTER_HALF, d);
  const c1Fade = sm(BRANCH_SHELF_O_MIN, BRANCH_SHELF_O_MIN + 0.8, o);
  return wLong * wLat * c1Fade;
}

// Shared branch shelf height blending exact branch roadY and existing terrain.
// Identical for High and Low meshes so both tiers agree exactly.
export function branchShelfHeight(o, z, base, roadYVal) {
  const w = branchShelfWeight(o, z);
  if (w <= 0) return base;
  const target = roadYVal - BRANCH_SHELF_DROP;
  return mix(base, target, w);
}

// Find parameter t in [0, 1] along cross-section segment [left -> right]
// where road-relative offset x - roadX(z) equals C1_HALF_WIDTH (7.50 m).
function clipEdgeToC1(lx, lz, rx, rz, roadXFn) {
  const offL = lx - roadXFn(lz);
  if (offL >= C1_HALF_WIDTH) return { x: lx, z: lz, t: 0, clipped: false };
  const offR = rx - roadXFn(rz);
  if (offR <= C1_HALF_WIDTH) return { x: rx, z: rz, t: 1, clipped: true };
  let lo = 0, hi = 1;
  for (let i = 0; i < 20; i++) {
    const mid = (lo + hi) * 0.5;
    const mx = mix(lx, rx, mid);
    const mz = mix(lz, rz, mid);
    if (mx - roadXFn(mz) < C1_HALF_WIDTH) lo = mid;
    else hi = mid;
  }
  const t = hi;
  return { x: mix(lx, rx, t), z: mix(lz, rz, t), t, clipped: true };
}

// Build paved branch asphalt in tile.road (zero extra draw calls/textures) and
// High-only curb detail in tile.prop strictly away from the shared C1 lane.
export function buildTownBranchGeometry(tile, id, mobile, helpers = {}) {
  if (!isBranchChunk(id)) return null;
  const roadXFn = helpers.roadX || roadX;
  const roadYFn = helpers.roadY || roadY;
  const tintFn = helpers.tint || (hex => [((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255]);
  const multFn = helpers.mult || ((c, k) => [c[0] * k, c[1] * k, c[2] * k]);

  const road = tile.road;
  const prop = tile.prop;
  const segments = mobile ? BRANCH_LOW_SEGMENTS : BRANCH_HIGH_SEGMENTS;
  const firstAsphaltV = road.p.length / 3;
  const firstAsphaltI = road.i.length;
  const firstCurbI = prop ? prop.i.length : 0;

  const samples = [];
  let clippedCount = 0;
  let maxOffset = -Infinity;

  // Monotonically increasing z from BRANCH_Z_END (-3828) to BRANCH_Z_START (-3660)
  // matches main C1 road quad winding so every triangle faces strictly +Y upward.
  for (let j = 0; j <= segments; j++) {
    const z = BRANCH_Z_END + BRANCH_SPAN_Z * (j / segments);
    const s = sampleBranchAtZ(z);
    if (!s) continue;
    maxOffset = Math.max(maxOffset, s.offset);
    const hw = s.asphaltHalfWidth;
    const lx = s.x - s.normalX * hw;
    const lz = s.z - s.normalZ * hw;
    const rx = s.x + s.normalX * hw;
    const rz = s.z + s.normalZ * hw;
    const leftClip = clipEdgeToC1(lx, lz, rx, rz, roadXFn);
    if (leftClip.clipped) clippedCount++;

    const leftOffRaw = lx - roadXFn(lz);
    const rightOff = rx - roadXFn(rz);
    const ly = roadYFn(leftClip.z);
    const ry = roadYFn(rz);
    const uL = mix(BRANCH_UV_U0, BRANCH_UV_U1, leftClip.t);
    const vL = leftClip.z / 48;
    const vR = rz / 48;

    const viL = road.v([leftClip.x, ly, leftClip.z], WHITE, [uL, vL]);
    const viR = road.v([rx, ry, rz], WHITE, [BRANCH_UV_U1, vR]);
    if (j > 0) road.q(viL - 2, viL, viR, viR - 2);

    samples.push({
      s,
      lx, lz, rx, rz, ly, ry,
      leftClip,
      leftOffRaw,
      rightOff
    });
  }

  // High-only grounded stone curbs strictly outside the shared C1 lane.
  // No fake lane directions, arrows, or crosswalk markings.
  let leftCurbSegments = 0;
  let rightCurbSegments = 0;
  if (!mobile && prop && samples.length >= 2) {
    const curbTop = tintFn(0xa59e90);
    const curbFace = multFn(curbTop, 0.86);
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i];
      const b = samples[i + 1];

      // Right (inland) curb: always clear of C1.
      if (a.rightOff >= CURB_CLEARANCE_OFFSET && b.rightOff >= CURB_CLEARANCE_OFFSET) {
        const ax0 = a.rx, az0 = a.rz, ay0 = a.ry;
        const bx0 = b.rx, bz0 = b.rz, by0 = b.ry;
        const ax1 = ax0 + a.s.normalX * CURB_WIDTH, az1 = az0 + a.s.normalZ * CURB_WIDTH;
        const bx1 = bx0 + b.s.normalX * CURB_WIDTH, bz1 = bz0 + b.s.normalZ * CURB_WIDTH;
        // Top cap (+Y)
        prop.face([ax0, ay0 + CURB_HEIGHT, az0], [bx0, by0 + CURB_HEIGHT, bz0],
          [bx1, by0 + CURB_HEIGHT, bz1], [ax1, ay0 + CURB_HEIGHT, az1], curbTop, 'xz');
        // Inner vertical face facing the branch asphalt
        prop.face([ax0, ay0 - CURB_SKIRT, az0], [ax0, ay0 + CURB_HEIGHT, az0],
          [bx0, by0 + CURB_HEIGHT, bz0], [bx0, by0 - CURB_SKIRT, bz0], curbFace, 'zy');
        // Outer grounded skirt
        prop.face([ax1, ay0 - CURB_SKIRT, az1], [bx1, by0 - CURB_SKIRT, bz1],
          [bx1, by0 + CURB_HEIGHT, bz1], [ax1, ay0 + CURB_HEIGHT, az1], multFn(curbFace, 0.90), 'zy');
        // A short sidewalk beyond the curb, raised just above the actual terrain.
        const ax2=ax1+a.s.normalX*.75,az2=az1+a.s.normalZ*.75;
        const bx2=bx1+b.s.normalX*.75,bz2=bz1+b.s.normalZ*.75;
        const surf=prop.surface||((x,z)=>roadYFn(z)-BRANCH_SHELF_DROP);
        prop.face([ax1,ay0+CURB_HEIGHT-.035,az1],[bx1,by0+CURB_HEIGHT-.035,bz1],
          [bx2,Math.max(by0+.04,surf(bx2,bz2)+.075),bz2],[ax2,Math.max(ay0+.04,surf(ax2,az2)+.075),az2],multFn(curbTop,1.12),'xz');
        rightCurbSegments++;
      }

      // Left (seaward) curb: ONLY where away from the shared C1 lane.
      if (!a.leftClip.clipped && !b.leftClip.clipped &&
          a.leftOffRaw >= CURB_CLEARANCE_OFFSET && b.leftOffRaw >= CURB_CLEARANCE_OFFSET) {
        const ax0 = a.lx, az0 = a.lz, ay0 = a.ly;
        const bx0 = b.lx, bz0 = b.lz, by0 = b.ly;
        const ax1 = ax0 - a.s.normalX * CURB_WIDTH, az1 = az0 - a.s.normalZ * CURB_WIDTH;
        const bx1 = bx0 - b.s.normalX * CURB_WIDTH, bz1 = bz0 - b.s.normalZ * CURB_WIDTH;
        // Top cap (+Y)
        prop.face([ax1, ay0 + CURB_HEIGHT, az1], [bx1, by0 + CURB_HEIGHT, bz1],
          [bx0, by0 + CURB_HEIGHT, bz0], [ax0, ay0 + CURB_HEIGHT, az0], curbTop, 'xz');
        // Inner vertical face facing the branch asphalt
        prop.face([ax0, ay0 - CURB_SKIRT, az0], [bx0, by0 - CURB_SKIRT, bz0],
          [bx0, by0 + CURB_HEIGHT, bz0], [ax0, ay0 + CURB_HEIGHT, az0], curbFace, 'zy');
        // Outer grounded skirt
        prop.face([ax1, ay0 - CURB_SKIRT, az1], [ax1, ay0 + CURB_HEIGHT, az1],
          [bx1, by0 + CURB_HEIGHT, bz1], [bx1, by0 - CURB_SKIRT, bz1], multFn(curbFace, 0.90), 'zy');
        const ax2=ax1-a.s.normalX*.75,az2=az1-a.s.normalZ*.75;
        const bx2=bx1-b.s.normalX*.75,bz2=bz1-b.s.normalZ*.75;
        const surf=prop.surface||((x,z)=>roadYFn(z)-BRANCH_SHELF_DROP);
        if(ax2-roadXFn(az2)>C1_HALF_WIDTH+.12&&bx2-roadXFn(bz2)>C1_HALF_WIDTH+.12)prop.face([ax2,Math.max(ay0+.04,surf(ax2,az2)+.075),az2],[bx2,Math.max(by0+.04,surf(bx2,bz2)+.075),bz2],
          [bx1,by0+CURB_HEIGHT-.035,bz1],[ax1,ay0+CURB_HEIGHT-.035,az1],multFn(curbTop,1.12),'xz');
        leftCurbSegments++;
      }
    }
  }

  return {
    id,
    mobile,
    routeId: BRANCH_ID,
    chunkId: TOWN_BRANCH_CHUNK_ID,
    stage: 'stage2b-private-visual-only',
    enabled: false,
    drivableInCurrentBuild: false,
    collisionResolved: false,
    terrainFlattened: true,
    zStart: BRANCH_Z_START,
    zEnd: BRANCH_Z_END,
    spanZ: BRANCH_SPAN_Z,
    peakOffset: TOWN_BRANCH_DESCRIPTOR.peakOffset,
    maxOffset,
    segments,
    clippedSamples: clippedCount,
    asphaltVertices: road.p.length / 3 - firstAsphaltV,
    asphaltTriangles: (road.i.length - firstAsphaltI) / 3,
    curbTriangles: prop ? (prop.i.length - firstCurbI) / 3 : 0,
    leftCurbSegments,
    rightCurbSegments,
    junctions: Object.freeze([SOUTH_JUNCTION.id, NORTH_JUNCTION.id])
  };
}
