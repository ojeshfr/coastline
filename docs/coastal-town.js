import {SHOP_SIGN_LABELS,shopLabelIndex,shopLabelAtlasUV} from './wayfinding.js';
import { planTownPeople } from './town-people-layout.js';
import {planScanLamp} from './town-scan-lamps.js';
import {appendTownBalconyLife} from './town-balcony-life.js';
/* Unique nonrepeating 576m coastal town approach on main route C1.
   Exact chunks: -20, -21, -22 (3 x 192m, z in [-4224, -3648]).
   Stage 1 scenic urban through-route; chunk -20 reserves the private Stage 2b
   visual service street corridor from town-route-graph.js (still non-drivable). */
import {
  TOWN_BRANCH_CHUNK_ID,
  BRANCH_ASPHALT_HALF_WIDTH,
  BRANCH_Z_START,
  BRANCH_Z_END,
  sampleBranchAtZ,
  projectOntoBranch,
  isInTownBranchReservedEnvelope,
  doesBoxOverlapBranchEnvelope
} from './town-route-graph.js';
const L = 192;
const PI = Math.PI;
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const mix = (a, b, t) => a + (b - a) * t;
const sm = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

export const TOWN_CHUNKS = Object.freeze([-20, -21, -22]);
export const TOWN_Z_MIN = -4224;
export const TOWN_Z_MAX = -3648;
export const TOWN_SIDEWALK_IN = 8.78;
export const TOWN_SIDEWALK_OUT = 12.65;
export const TOWN_INFO = Object.freeze({
  name: 'Coastal Town',
  descriptor: 'Town Approach (Stage 1 through-route)',
  chunks: TOWN_CHUNKS,
  zMin: TOWN_Z_MIN,
  zMax: TOWN_Z_MAX,
  length: TOWN_Z_MAX - TOWN_Z_MIN,
  navigableSideStreets: false
});

// Reserved footprints on chunk -21 so the legacy olive press & cottage remain
// intact with zero overlapping town blocks.
const LEGACY_RESERVES = Object.freeze([
  { id: -21, name: 'olivePress', oMin: 15.6, oMax: 30.2, zMin: -3912.2, zMax: -3895.8 },
  { id: -21, name: 'cottage', oMin: 19.0, oMax: 30.0, zMin: -3931.0, zMax: -3917.0 }
]);

export function isTownChunk(id) {
  return id === -20 || id === -21 || id === -22;
}

// Smooth envelope strictly ZERO at and beyond [-4224, -3648] so seams with
// neighbouring chunks -19 and -23 match to the exact bit.
export function townWeight(z) {
  if (z <= TOWN_Z_MIN || z >= TOWN_Z_MAX) return 0;
  return sm(0, 36, TOWN_Z_MAX - z) * sm(0, 36, z - TOWN_Z_MIN);
}

// Gentle two-tier urban shelf on the inland side (o > 8.4).
// Road edge, asphalt, seaward coast and chunks outside [-20,-21,-22] are untouched.
// Lower bench height matches existing village bench (roadY + 0.92) so chunk -21's
// olive press keeps its audited grade envelope.
export function townShelfHeight(o, z, base, roadYVal) {
  if (o <= 8.4 || o >= 62) return base;
  const w = townWeight(z);
  if (w <= 0) return base;
  const lower = roadYVal + 0.92;
  const upperRise = 3.15 * sm(33.2, 37.6, o) + 0.03 * Math.max(0, o - 34);
  const target = lower + upperRise;
  const lat = sm(8.4, 11.4, o) * (1 - sm(46, 62, o));
  return mix(base, target, w * lat);
}

// High-quality inland transition behind the founded town. The old shelf fades
// back to raw hills over only 16m (46..62), creating a steep artificial wall.
// Keep the entire existing foreground shelf intact, ease into broad foothill
// grade, then continuously rejoin the original natural terrain farther inland.
export function townHighHillsideHeight(o, z, base, roadYVal) {
  if (o <= 46) return townShelfHeight(o, z, base, roadYVal);
  if (o >= 132) return base;
  const w = townWeight(z);
  if (w <= 0) return base;
  const distance = o - 46;
  const shelf = roadYVal + 0.92 + 3.15 + 0.03 * (o - 34);
  const rise = 0.36 * distance * sm(46, 66, o);
  const shoulder = shelf + rise;
  return mix(base, shoulder, w * (1 - sm(46, 132, o)));
}

export function townReserveUpper(z) {
  const w = townWeight(z);
  if (w <= 0) return 0;
  return 11.5 + 34.5 * sm(0.02, 0.35, w);
}

// Excludes wild vegetation, boulders, groundcover and hero cliff scans from
// overlapping the town's sidewalk, forecourts and terraced buildings.
export function isTownReserved(o, z, pad = 0) {
  if (o <= 7.5) return false;
  if (isInTownBranchReservedEnvelope(o, z, pad)) return true;
  const w = townWeight(z);
  if (w <= 0.01) return false;
  return o - pad < townReserveUpper(z);
}

// Restrained Boccadasse / Camogli / Ericeira-inspired coastal plaster palette.
// Mineral, sun-faded hues — warm ivory, apricot, ochre, terracotta rose, sea-sage, powder blue.
const WALL_PALETTE = Object.freeze([
  0xe4dccb, 0xdca989, 0xd9bd82, 0xcf9482,
  0xb2c1b4, 0xaebcc6, 0xd6c4a6, 0xd5a48e
]);
const ROOF_PALETTE = Object.freeze([0x965f47, 0x825b47, 0x6b6b64, 0xa3694a]);
const SHUTTER_PALETTE = Object.freeze([0x2f5446, 0x3e5866, 0x4e5945, 0x6b4f3b]);
const AWNING_PALETTE = Object.freeze([0x9e4b3a, 0x2f6356, 0x324d66, 0xb07c36, 0x7d3f44]);
const AWNING_STRIPE_ALT = Object.freeze([0xe9e1cf, 0xebe5d6, 0xece9df, 0xede6d5, 0xe8dfd0]);
const SIGN_PALETTE = Object.freeze([0x274c45, 0x7a3d34, 0x2e455c, 0x5c4938, 0x3f5747]);

// Per-chunk bounded budgets for High street-level lived-in dressing.
export const TOWN_STREET_LIFE_LIMITS = Object.freeze({
  maxPropsPerChunk: 42,
  minClearFromC1Asphalt: 8.85,
  minCafeOffset: 11.4,
  maxSlopeDelta: 0.44,
  minBuildingPad: 0.28,
  minBranchCorridorClear: 4.28
});

// Per-chunk bounded budgets for V90 architectural facade depth pass.
export const TOWN_FACADE_DEPTH_LIMITS = Object.freeze({
  maxIncrementalTrianglesTotal: 14000,
  maxIncrementalTrianglesPerChunk: 6000,
  minLouveredWindowsTotal: 40,
  minShopDisplaysTotal: 15,
  minGableVentsTotal: 12,
  minBalconyCorbelsTotal: 20,
  minAwningBracketsTotal: 20
});

// Bounded pedestrian doorstep-access limits connecting real building entrances
// to the existing service-street sidewalk or main C1 promenade.
const BRANCH_CURB_WIDTH = 0.28;
const BRANCH_SIDEWALK_WIDTH = 0.75;
const BRANCH_SIDEWALK_OUTER = BRANCH_ASPHALT_HALF_WIDTH + BRANCH_CURB_WIDTH + BRANCH_SIDEWALK_WIDTH; // 4.28m
export const TOWN_DOORSTEP_LIMITS = Object.freeze({
  minWidth: 1.25,
  maxWidth: 1.65,
  maxRiser: 0.22,
  minTread: 0.26,
  minStepsForHandrail: 3,
  maxSlopeDrop: 2.85,
  minBurial: 0.16,
  minBranchEdgeDist: BRANCH_SIDEWALK_OUTER,
  minC1Offset: 8.70,
  minPropPad: 0.18,
  minTreePad: 0.88,
  minLampPad: 0.45,
  minBuildingPad: 0.12,
  maxLinksPerChunk: 18
});

function pick(arr, r) {
  return arr[Math.floor(clamp(r, 0, 0.999999) * arr.length)];
}

function overlapsLegacyReserve(id, minO, maxO, minZ, maxZ) {
  for (const r of LEGACY_RESERVES) {
    if (r.id !== id) continue;
    if (maxO > r.oMin && minO < r.oMax && maxZ > r.zMin && minZ < r.zMax) return true;
  }
  return false;
}

function sidewalkOuter(z) {
  const w = townWeight(z);
  // Subtle paved pocket widenings along the 576m route without any side-street turnouts.
  const pocketA = Math.exp(-(((z + 3755) / 22) ** 2)) * 2.0;
  const pocketB = Math.exp(-(((z + 3948) / 24) ** 2)) * 2.2;
  const pocketC = Math.exp(-(((z + 4118) / 20) ** 2)) * 1.8;
  return mix(TOWN_SIDEWALK_IN + 0.15, TOWN_SIDEWALK_OUT + pocketA + pocketB + pocketC, sm(0.0, 0.65, w));
}

// Evaluate exact triangulated surface across a building footprint so zero
// corners float and steep cliff sides are rejected or stepped cleanly.
function sampleLot(o, z, w, d, row, surface, roadX, roadSlope) {
  const x = roadX(z) + o;
  const angle = Math.atan(roadSlope(z));
  const co = Math.cos(angle), si = Math.sin(angle);
  const toWorld = (lx, lz) => [x + lx * co + lz * si, z - lx * si + lz * co];
  const pad = 0.25;
  let minY = Infinity, maxY = -Infinity;
  let minOff = Infinity, maxOff = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let roadEdgeY = 0, edgeSamples = 0;

  for (let i = 0; i <= 3; i++) {
    const lx = mix(-w * 0.5 - pad, w * 0.5 + pad, i / 3);
    for (let j = 0; j <= 3; j++) {
      const lz = mix(-d * 0.5 - pad, d * 0.5 + pad, j / 3);
      const [wx, wz] = toWorld(lx, lz);
      const y = surface(wx, wz);
      if (!Number.isFinite(y)) return null;
      const off = wx - roadX(wz);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minOff = Math.min(minOff, off);
      maxOff = Math.max(maxOff, off);
      minZ = Math.min(minZ, wz);
      maxZ = Math.max(maxZ, wz);
      if (i === 0) { roadEdgeY += y; edgeSamples++; }
    }
  }
  const grade = maxY - minY;
  const maxGrade = row === 0 ? 2.6 : 3.6;
  if (minOff < 13.0 || grade > maxGrade) return null;

  const avgEdgeY = edgeSamples ? roadEdgeY / edgeSamples : minY;
  // Set ground floor just above the roadside ground; if rear terrain rises
  // noticeably, step up modestly so the facade never looks buried.
  const yFloor = Math.max(avgEdgeY + 0.14, maxY - (row === 0 ? 0.65 : 0.95));
  const yBase = minY - 0.38;
  return {
    x, z, o, w, d, angle, co, si,
    yBase, yFloor, minY, maxY, grade,
    minOff, maxOff, minZ, maxZ,
    minBurial: minY - yBase,
    toWorld
  };
}

// Deterministic architectural layout for each of the 3 unique town chunks.
// Chunk -20: Entry quarter (northbound from z=-3648 -> -3840)
// Chunk -21: Central core (z=-3840 -> -4032, frames olivePress & cottage)
// Chunk -22: Upper terrace & exit quarter (z=-4032 -> -4224)
export function planTownChunk(id, { surface, roadX, roadSlope, h2 }) {
  if (!isTownChunk(id)) return { buildings: [], streetTrees: [], lamps: [], sidewalk: [] };
  const z0 = id * L;
  const buildings = [];
  const streetTrees = [];
  const lamps = [];

  // Primary roadside facade row: continuous coastal town rhythm along z.
  // Ordered south-to-north (decreasing z).
  const layouts = {
    [-20]: [
      // Private Stage 2b layout: respects the reserved 168m service street corridor
      // curving inland to 28m, framing a central block between C1 and the branch.
      { dz: 10,  o: 19.2, w: 9.0, d: 12.4, floors: 3, roof: 'pitched', shop: true,  balcony: true },
      { dz: 26,  o: 21.0, w: 8.4, d: 11.4, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      { dz: 44,  o: 27.2, w: 7.6, d: 11.6, floors: 3, roof: 'pitched', shop: true,  balcony: true },
      { dz: 88,  o: 16.8, w: 5.6, d: 10.6, floors: 2, roof: 'pitched', shop: true,  balcony: false },
      { dz: 104, o: 16.8, w: 5.6, d: 10.6, floors: 2, roof: 'flat',    shop: true,  balcony: false },
      { dz: 152, o: 26.0, w: 7.6, d: 11.6, floors: 2, roof: 'pitched', shop: true,  balcony: false },
      { dz: 168, o: 20.5, w: 8.4, d: 11.4, floors: 2, roof: 'flat',    shop: false, balcony: false }
    ],
    [-21]: [
      // Central core: taller 3-4 storey terraced town blocks.
      // Carefully leaves courtyard space around cottage (z=-3924) & olivePress (z=-3904).
      { dz: 182, o: 19.3, w: 9.2, d: 13.4, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      { dz: 164, o: 19.0, w: 9.6, d: 14.0, floors: 4, roof: 'pitched', shop: true,  balcony: true },
      { dz: 146, o: 19.5, w: 9.0, d: 12.6, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      // Gap at dz=106..136 hosts existing historic olivePress (z=-3904) & cottage (z=-3924).
      { dz: 82,  o: 19.4, w: 9.4, d: 13.2, floors: 4, roof: 'pitched', shop: true,  balcony: true },
      { dz: 64,  o: 19.0, w: 9.0, d: 12.4, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      { dz: 46,  o: 19.6, w: 9.6, d: 14.2, floors: 4, roof: 'pitched', shop: true,  balcony: true },
      { dz: 28,  o: 19.2, w: 9.2, d: 12.8, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      { dz: 10,  o: 19.5, w: 9.2, d: 13.0, floors: 3, roof: 'pitched', shop: true,  balcony: true }
    ],
    [-22]: [
      // Upper terrace & exit quarter: tapers back to coastal road near z=-4224.
      { dz: 182, o: 19.4, w: 9.2, d: 13.0, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      { dz: 164, o: 19.1, w: 9.4, d: 13.6, floors: 4, roof: 'pitched', shop: true,  balcony: true },
      { dz: 146, o: 19.6, w: 9.0, d: 12.2, floors: 3, roof: 'pitched', shop: true,  balcony: false },
      { dz: 128, o: 19.2, w: 9.4, d: 13.4, floors: 3, roof: 'flat',    shop: true,  balcony: true },
      { dz: 110, o: 19.5, w: 9.0, d: 12.6, floors: 3, roof: 'pitched', shop: true,  balcony: true },
      { dz: 91,  o: 19.8, w: 9.2, d: 12.4, floors: 2, roof: 'flat',    shop: true,  balcony: false },
      { dz: 73,  o: 19.4, w: 8.8, d: 12.2, floors: 2, roof: 'pitched', shop: true,  balcony: true },
      { dz: 54,  o: 20.1, w: 8.6, d: 11.6, floors: 2, roof: 'pitched', shop: false, balcony: false }
    ]
  };

  // Secondary upper hillside row (set back on the upper terrace for skyline depth).
  const rearLayouts = {
    [-20]: [
      // Upper terrace & outer flank lots clear of the reserved service street envelope.
      { dz: 60,  o: 32.0, w: 6.0, d: 11.6, floors: 3, roof: 'pitched' },
      { dz: 78,  o: 38.0, w: 4.6, d: 10.2, floors: 3, roof: 'flat' },
      { dz: 96,  o: 38.4, w: 4.6, d: 10.8, floors: 4, roof: 'pitched' },
      { dz: 116, o: 38.0, w: 4.6, d: 10.2, floors: 3, roof: 'flat' },
      { dz: 134, o: 31.8, w: 6.0, d: 11.6, floors: 3, roof: 'pitched' }
    ],
    [-21]: [
      { dz: 170, o: 29.04, w: 6.1, d: 14.6, floors: 4, roof: 'flat' },
      { dz: 138, o: 28.89, w: 6.1, d: 13.4, floors: 3, roof: 'pitched' },
      { dz: 102, o: 29.21, w: 6.1, d: 14.0, floors: 4, roof: 'pitched' },
      { dz: 68,  o: 29.0, w: 6.1, d: 13.8, floors: 3, roof: 'flat' },
      { dz: 34,  o: 29.11, w: 6.1, d: 14.2, floors: 4, roof: 'pitched' }
    ],
    [-22]: [
      { dz: 172, o: 29.0, w: 6.1, d: 13.8, floors: 3, roof: 'flat' },
      { dz: 138, o: 29.11, w: 6.1, d: 13.4, floors: 4, roof: 'pitched' },
      { dz: 104, o: 28.96, w: 6.1, d: 13.0, floors: 3, roof: 'flat' },
      { dz: 72,  o: 29.25, w: 6.1, d: 12.4, floors: 2, roof: 'pitched' }
    ]
  };

  const addSpec = (spec, idx, row) => {
    const z = z0 + spec.dz;
    const lot = sampleLot(spec.o, z, spec.w, spec.d, row, surface, roadX, roadSlope);
    if (!lot) return;
    if (overlapsLegacyReserve(id, lot.minOff, lot.maxOff, lot.minZ, lot.maxZ)) return;
    if (id === TOWN_BRANCH_CHUNK_ID && doesBoxOverlapBranchEnvelope(lot.minOff, lot.maxOff, lot.minZ, lot.maxZ, 0)) return;
    const seed = Math.abs(id) * 1000 + row * 100 + idx;
    const floorH = spec.shop ? 3.25 : 2.90;
    const upperH = 2.85;
    const h = floorH + Math.max(0, spec.floors - 1) * upperH;
    buildings.push({
      ...lot,
      id,
      row,
      seed,
      floors: spec.floors,
      floorH,
      upperH,
      h,
      roofType: spec.roof,
      shop: !!spec.shop,
      balcony: !!spec.balcony && spec.floors >= 2,
      wallColor: pick(WALL_PALETTE, h2(id, seed, 5101)),
      roofColor: pick(ROOF_PALETTE, h2(id, seed, 5102)),
      shutterColor: pick(SHUTTER_PALETTE, h2(id, seed, 5103)),
      awningColor: pick(AWNING_PALETTE, h2(id, seed, 5104)),
      awningAltColor: pick(AWNING_STRIPE_ALT, h2(id, seed, 5104)),
      signColor: pick(SIGN_PALETTE, h2(id, seed, 5105))
    });
  };

  (layouts[id] || []).forEach((s, i) => addSpec(s, i, 0));
  (rearLayouts[id] || []).forEach((s, i) => addSpec(s, i, 1));

  // Street lamps along the outer curb edge inside the paved town corridor.
  const lampStart = id === -22 ? 40 : 12;
  const lampEnd = id === -20 ? 156 : 186;
  for (let dz = lampStart; dz <= lampEnd; dz += 24) {
    const z = z0 + dz;
    if (townWeight(z) < 0.25) continue;
    const o = 10.15;
    if (id === TOWN_BRANCH_CHUNK_ID && isInTownBranchReservedEnvelope(o, z, 0.5)) continue;
    const x = roadX(z) + o;
    const y = surface(x, z);
    if (!Number.isFinite(y)) continue;
    lamps.push({ x, y, z, o, angle: -Math.atan(roadSlope(z)) });
  }

  // Minor street trees placed cleanly in stone-curbed sidewalk pits (never intruding
  // onto the road or overlapping buildings / legacy chunk -21 reserves).
  const treeStart = id === -22 ? 48 : 22;
  const treeEnd = id === -20 ? 152 : 178;
  for (let dz = treeStart; dz <= treeEnd; dz += 30) {
    const z = z0 + dz;
    if (townWeight(z) < 0.35) continue;
    const o = 11.55;
    if (id === TOWN_BRANCH_CHUNK_ID && isInTownBranchReservedEnvelope(o, z, 1.5)) continue;
    const x = roadX(z) + o;
    const y = surface(x, z);
    if (!Number.isFinite(y)) continue;
    const h = 4.2 + 1.5 * h2(id, dz, 5201);
    const w = Math.min(h * 0.78, (o - 8.35) * 1.75);
    if (w < 2.2) continue;
    if (overlapsLegacyReserve(id, o - 1.2, o + 1.2, z - 1.2, z + 1.2)) continue;
    const slot = Math.floor(h2(id, dz, 5202) * 3); // restrained cypress/olive cards
    streetTrees.push({ x, y, z, o, slot, w, h, rot: h2(id, dz, 5203) * Math.PI * 2 });
  }

  // Sidewalk stations on a 3m grid following the local terrain.
  const zStart = id === -22 ? z0 + 6 : z0;
  const zEnd = id === -20 ? z0 + L - 6 : z0 + L;
  const sidewalk = [];
  for (let z = zStart; z <= zEnd + 0.01; z += 3) {
    const zz = Math.min(z, zEnd);
    const wgt = townWeight(zz);
    if (wgt <= 0.005) continue;
    const hi = sidewalkOuter(zz);
    if (id === TOWN_BRANCH_CHUNK_ID && doesBoxOverlapBranchEnvelope(TOWN_SIDEWALK_IN, hi, zz - 1.5, zz + 1.5, 0)) continue;
    sidewalk.push({ z: zz, lo: TOWN_SIDEWALK_IN, hi, w: wgt });
  }

  return { buildings, streetTrees, lamps, sidewalk };
}

function addLowBuilding(b, s, { box, tint, mult }) {
  const wall = tint(s.wallColor);
  const roof = tint(s.roofColor);
  const recess = tint(0x3a4345);
  const p = (lx, ly, lz) => [s.x + lx * s.co + lz * s.si, ly, s.z - lx * s.si + lz * s.co];
  const bx = (lx, cy, lz, w, h, d, col) => {
    const q = p(lx, cy, lz);
    box(b, q[0], q[1], q[2], w, h, d, col, s.angle, false);
  };
  // One founded mass in Low mode: same footprint and roof elevation,
  // grounded from the sampled lowest surface without a second plinth mesh.
  const bodyTop=s.yFloor+s.h;
  bx(0,(s.yBase+bodyTop)*0.5,0,s.w,bodyTop-s.yBase,s.d,wall);
  if (s.shop) {
    // Simple dark shopfront shadow band (no text/logos).
    bx(-s.w * 0.5 - 0.05, s.yFloor + 1.35, 0, 0.08, 2.0, s.d * 0.78, recess);
  }
  if (s.roofType === 'pitched') {
    const top = s.yFloor + s.h;
    const peak = top + Math.min(1.55, s.w * 0.18);
    const a = s.w * 0.5 + 0.32, l = s.d * 0.5 + 0.28;
    b.face(p(-a, top, -l), p(0, peak, -l), p(0, peak, l), p(-a, top, l), roof);
    b.face(p(0, peak, -l), p(a, top, -l), p(a, top, l), p(0, peak, l), mult(roof, 0.80));
    b.tri(p(-s.w * 0.5, top, -s.d * 0.5), p(0, peak - 0.05, -s.d * 0.5), p(s.w * 0.5, top, -s.d * 0.5), wall);
    b.tri(p(s.w * 0.5, top, s.d * 0.5), p(0, peak - 0.05, s.d * 0.5), p(-s.w * 0.5, top, s.d * 0.5), wall);
  } else {
    bx(0, s.yFloor + s.h + 0.26, 0, s.w + 0.18, 0.52, s.d + 0.18, mult(wall, 0.90));
  }
}

// Striped sloped canvas awning with scalloped valance drop (zero textures).
function addStripedAwning(b, p, faceX, dir, ay0, z0, z1, proj, drop, colA, colB, mult) {
  const stripes = 5;
  const ax0 = faceX + dir * 0.14;
  const ax1 = faceX + dir * proj;
  const ay1 = ay0 - drop;
  for (let k = 0; k < stripes; k++) {
    const az0 = mix(z0, z1, k / stripes);
    const az1 = mix(z0, z1, (k + 1) / stripes);
    const col = k % 2 === 0 ? colA : colB;
    if (dir < 0) {
      b.face(p(ax0, ay0, az0), p(ax1, ay1, az0), p(ax1, ay1, az1), p(ax0, ay0, az1), col);
      b.face(p(ax1, ay1 - 0.18, az0), p(ax1, ay1 - 0.18, az1), p(ax1, ay1, az1), p(ax1, ay1, az0), mult(col, 0.84));
    } else {
      b.face(p(ax0, ay0, az1), p(ax1, ay1, az1), p(ax1, ay1, az0), p(ax0, ay0, az0), col);
      b.face(p(ax1, ay1 - 0.18, az1), p(ax1, ay1 - 0.18, az0), p(ax1, ay1, az0), p(ax1, ay1, az1), mult(col, 0.84));
    }
  }
}

// Original geometric shop blade sign projecting perpendicular to the facade so
// approaching drivers read storefront rhythm at 30-40 km/h (no text/logos/textures).
function addBladeSign(bx, faceX, dir, sy, sz, plateCol, cream, iron, variant) {
  bx(faceX + dir * 0.42, sy + 0.30, sz, 0.82, 0.055, 0.055, iron);
  bx(faceX + dir * 0.56, sy - 0.02, sz, 0.62, 0.50, 0.065, plateCol);
  // Subtle contrasting border bar & clean original geometric emblem motif.
  bx(faceX + dir * 0.56, sy + 0.18, sz, 0.54, 0.045, 0.085, cream);
  bx(faceX + dir * 0.56, sy - 0.22, sz, 0.54, 0.045, 0.085, cream);
  if (variant % 3 === 0) {
    bx(faceX + dir * 0.56, sy - 0.02, sz, 0.22, 0.18, 0.09, cream);
  } else if (variant % 3 === 1) {
    bx(faceX + dir * 0.56, sy + 0.03, sz, 0.34, 0.06, 0.09, cream);
    bx(faceX + dir * 0.56, sy - 0.08, sz, 0.20, 0.06, 0.09, cream);
  } else {
    bx(faceX + dir * 0.47, sy - 0.02, sz, 0.10, 0.22, 0.09, cream);
    bx(faceX + dir * 0.65, sy - 0.02, sz, 0.10, 0.22, 0.09, cream);
  }
}

// A thin printed face sits just outside the ORIGINAL board geometry and
// relief motif. Every face uses the shared town sign batch, not prop materials.
// No added support, collision geometry or texture. Same UV orientation from
// the outward viewer on either blade side.
function emitShopFace(batch,records,s,index,kind,side,points,local){
 if(!batch||index<0)return;
 const uv=shopLabelAtlasUV(index,kind);const [u0,v0,u1,v1]=uv;
 const i=batch.p.length/3;
 batch.v(points[0],[1,1,1],[u0,v0]);batch.v(points[1],[1,1,1],[u1,v0]);
 batch.v(points[2],[1,1,1],[u1,v1]);batch.v(points[3],[1,1,1],[u0,v1]);
 batch.q(i,i+1,i+2,i+3);
 records.push({seed:s.seed,shopType:SHOP_SIGN_LABELS[index].shopType,label:SHOP_SIGN_LABELS[index].label,index,kind,side,
   points,uv,firstVertex:i,local});
}
function addFasciaLabel(batch,records,s,p,faceX,sy,bz,boardWidth,index){
 const fx=faceX-.171,halfW=boardWidth*.5-.075,lo=sy-.145,hi=sy+.145,z0=bz-halfW,z1=bz+halfW;
 emitShopFace(batch,records,s,index,'fascia','front',
  [p(fx,lo,z0),p(fx,lo,z1),p(fx,hi,z1),p(fx,hi,z0)],
  {fx,lo,hi,z0,z1,boardWidth,sy,bz,faceX,standOff:.006});
}
function addBladeLabels(batch,records,s,p,faceX,dir,sy,sz,index){
 const cx=faceX+dir*.56,x0=cx-.26,x1=cx+.26,lo=sy-.177,hi=sy+.135;
 for(const side of [-1,1]){
  const z=sz+side*.048;
  const points=side>0?[p(x0,lo,z),p(x1,lo,z),p(x1,hi,z),p(x0,hi,z)]
   :[p(x1,lo,z),p(x0,lo,z),p(x0,hi,z),p(x1,hi,z)];
  emitShopFace(batch,records,s,index,'blade',side>0?'positive-z':'negative-z',points,
    {faceX,dir,cx,x0,x1,lo,hi,sz,z,sy,standOff:.003});
 }
}

// Compact window flower box with leafy green tuft & optional coral blossom accent.
function addFlowerBox(bx, faceX, dir, y, z, terra, leaf, petal, hasPetal) {
  bx(faceX + dir * 0.21, y, z, 0.24, 0.20, 0.84, terra);
  bx(faceX + dir * 0.21, y + 0.16, z - 0.20, 0.22, 0.18, 0.32, leaf);
  bx(faceX + dir * 0.22, y + 0.18, z + 0.19, 0.22, 0.20, 0.30, leaf);
  if (hasPetal) bx(faceX + dir * 0.25, y + 0.27, z, 0.14, 0.10, 0.22, petal);
}

// Outward-facing local-space quads (2 tris each, zero buried back faces).
function wallQuad(b, p, fx, dir, y0, y1, z0, z1, col, tag = null) {
  const uv = tag === 5 ? { plane: 'zy', scale: 1, tag: 5 }
    : tag === 3 ? { plane: 'zy', scale: 1, tag: 3 }
    : tag === true ? 'zy' : null;
  if (dir < 0) b.face(p(fx, y0, z0), p(fx, y0, z1), p(fx, y1, z1), p(fx, y1, z0), col, uv);
  else b.face(p(fx, y0, z1), p(fx, y0, z0), p(fx, y1, z0), p(fx, y1, z1), col, uv);
}
function sideQuad(b, p, fz, dirZ, y0, y1, x0, x1, col, tag = null) {
  const uv = tag === 5 ? { plane: 'xy', scale: 1, tag: 5 }
    : tag === 3 ? { plane: 'xy', scale: 1, tag: 3 }
    : tag === true ? 'xy' : null;
  if (dirZ > 0) b.face(p(x0, y0, fz), p(x1, y0, fz), p(x1, y1, fz), p(x0, y1, fz), col, uv);
  else b.face(p(x1, y0, fz), p(x0, y0, fz), p(x0, y1, fz), p(x1, y1, fz), col, uv);
}

// Raised masonry casing with a genuine shallow return to the inset glass.
// The underlying wall stays solid; trim, reveals and separate panes form a single
// opaque facade assembly, not coplanar plates painted over one another.
function addInsetUpperWindow(b, p, faceX, dir, cy, cz, ww, wh, trim, glass, mult, lit, style) {
  const innerZ0 = cz - ww * 0.5, innerZ1 = cz + ww * 0.5;
  const innerY0 = cy - wh * 0.5, innerY1 = cy + wh * 0.5;
  const outerZ0 = innerZ0 - 0.09, outerZ1 = innerZ1 + 0.09;
  const outerY0 = innerY0 - 0.09, outerY1 = innerY1 + 0.09;
  const front = faceX + dir * 0.145, recess = faceX + dir * 0.045;
  const x0 = Math.min(recess, front), x1 = Math.max(recess, front);
  const stoneTint = mult(trim, [0.94, 0.86, 1.0][style]);
  // Four non-overlapping casing faces. Existing masonry UVs provide real texture.
  wallQuad(b, p, front, dir, outerY0, innerY0, outerZ0, outerZ1, stoneTint, true);
  wallQuad(b, p, front, dir, innerY1, outerY1, outerZ0, outerZ1, stoneTint, true);
  wallQuad(b, p, front, dir, innerY0, innerY1, outerZ0, innerZ0, stoneTint, true);
  wallQuad(b, p, front, dir, innerY0, innerY1, innerZ1, outerZ1, stoneTint, true);
  // Four actual 10cm inner reveal surfaces; side faces point into aperture.
  sideQuad(b, p, innerZ0, 1, innerY0, innerY1, x0, x1, stoneTint, true);
  sideQuad(b, p, innerZ1, -1, innerY0, innerY1, x0, x1, stoneTint, true);
  const flat = (y, z0, z1, xa, xb, up, c) => {
    const a = p(xa, y, z0), d = p(xb, y, z0), c1 = p(xb, y, z1), e = p(xa, y, z1);
    if (up) b.face(a, e, c1, d, c, 'xz'); else b.face(a, d, c1, e, c, 'xz');
  };
  flat(innerY0, innerZ0, innerZ1, x0, x1, true, stoneTint);
  flat(innerY1, innerZ0, innerZ1, x0, x1, false, stoneTint);
  // Outer casing returns join the original plaster with no hanging edges.
  const xa = Math.min(faceX, front), xb = Math.max(faceX, front);
  sideQuad(b, p, outerZ0, -1, outerY0, outerY1, xa, xb, stoneTint, true);
  sideQuad(b, p, outerZ1, 1, outerY0, outerY1, xa, xb, stoneTint, true);
  flat(outerY0, outerZ0, outerZ1, xa, xb, false, stoneTint);
  flat(outerY1, outerZ0, outerZ1, xa, xb, true, stoneTint);
  // Independent opaque panes; upper/light interior tone varies by window style.
  // Keep the same lit-window atlas tag and restrained neutral glass palette.
  const midY = cy + [0.08, 0.19, -0.06][style], barY = 0.028, barZ = 0.037;
  const sash = mult(trim, [0.76, 0.83, 0.92][style]);
  const topGlass = mult(glass, [0.96, 1.10, 0.85][style]);
  const bottomGlass = mult(glass, [0.80, 0.84, 0.95][style]);
  for (const [za, zb] of [[innerZ0, cz - barZ], [cz + barZ, innerZ1]]) {
    wallQuad(b, p, recess, dir, innerY0, midY - barY, za, zb, bottomGlass, lit ? 5 : null);
    wallQuad(b, p, recess, dir, midY + barY, innerY1, za, zb, topGlass, lit ? 5 : null);
    wallQuad(b, p, recess, dir, midY - barY, midY + barY, za, zb, sash);
  }
  wallQuad(b, p, recess, dir, innerY0, innerY1, cz - barZ, cz + barZ, sash);
}

// Slim angled wrought-iron struts supporting sloped canvas awnings.
function addAwningBrackets(b, p, faceX, dir, ay0, z0, z1, proj, drop, iron) {
  const xWall = faceX + dir * 0.04;
  const xOut = faceX + dir * (proj * 0.78);
  const yTop = ay0 - drop * 0.78 - 0.02;
  const yBot = ay0 - drop - 0.34;
  const halfT = 0.022;
  for (const bz of [z0 + 0.09, z1 - 0.09]) {
    if (dir < 0) {
      b.face(p(xWall, yBot, bz - halfT), p(xOut, yTop, bz - halfT), p(xOut, yTop + 0.042, bz - halfT), p(xWall, yBot + 0.042, bz - halfT), iron);
      b.face(p(xOut, yTop, bz + halfT), p(xWall, yBot, bz + halfT), p(xWall, yBot + 0.042, bz + halfT), p(xOut, yTop + 0.042, bz + halfT), iron);
    } else {
      b.face(p(xOut, yTop, bz - halfT), p(xWall, yBot, bz - halfT), p(xWall, yBot + 0.042, bz - halfT), p(xOut, yTop + 0.042, bz - halfT), iron);
      b.face(p(xWall, yBot, bz + halfT), p(xOut, yTop, bz + halfT), p(xOut, yTop + 0.042, bz + halfT), p(xWall, yBot + 0.042, bz + halfT), iron);
    }
  }
}

// Three tapered carved stone corbels grounding a projecting balcony slab (24 tris/balcony).
function addBalconyCorbels(b, p, faceX, dir, slabBottomY, wz, bw, bd, stone, mult) {
  const darkStone = mult(stone, 0.76);
  const midStone = mult(stone, 0.88);
  const x0 = faceX + dir * 0.01;
  const x1 = faceX + dir * (bd * 0.80);
  const yTop = slabBottomY;
  const yBot = slabBottomY - 0.44;
  const halfW = 0.105;
  for (const cz of [wz - bw * 0.36, wz, wz + bw * 0.36]) {
    // Front lip face
    wallQuad(b, p, x1, dir, yTop - 0.14, yTop, cz - halfW, cz + halfW, midStone, true);
    // Side cheek faces + sloped soffit
    if (dir < 0) {
      b.face(p(x0, yBot, cz - halfW), p(x1, yTop - 0.14, cz - halfW), p(x1, yTop, cz - halfW), p(x0, yTop, cz - halfW), stone, 'xy');
      b.face(p(x1, yTop - 0.14, cz + halfW), p(x0, yBot, cz + halfW), p(x0, yTop, cz + halfW), p(x1, yTop, cz + halfW), stone, 'xy');
      b.face(p(x0, yBot, cz + halfW), p(x1, yTop - 0.14, cz + halfW), p(x1, yTop - 0.14, cz - halfW), p(x0, yBot, cz - halfW), darkStone, 'xz');
    } else {
      b.face(p(x1, yTop - 0.14, cz - halfW), p(x0, yBot, cz - halfW), p(x0, yTop, cz - halfW), p(x1, yTop, cz - halfW), stone, 'xy');
      b.face(p(x0, yBot, cz + halfW), p(x1, yTop - 0.14, cz + halfW), p(x1, yTop, cz + halfW), p(x0, yTop, cz + halfW), stone, 'xy');
      b.face(p(x1, yTop - 0.14, cz + halfW), p(x0, yBot, cz + halfW), p(x0, yBot, cz - halfW), p(x1, yTop - 0.14, cz - halfW), darkStone, 'xz');
    }
  }
}

// Restrained horizontal louver slats on selected visible shutter leaves (4 slats/leaf).
function addShutterLouvers(b, p, faceX, dir, wcy, wz, ww, wh, shutter, mult) {
  const slatCol = mult(shutter, 0.72);
  const fx = faceX + dir * 0.142;
  const slatCount = 4;
  for (const side of [-1, 1]) {
    const sz = wz + side * (ww * 0.5 + 0.24);
    for (let k = 0; k < slatCount; k++) {
      const sy = mix(wcy - wh * 0.36, wcy + wh * 0.36, k / (slatCount - 1));
      wallQuad(b, p, fx, dir, sy - 0.045, sy + 0.025, sz - 0.115, sz + 0.115, slatCol);
    }
  }
}

// Opaque layered interior display for ground-floor shopfront windows.
// shopType: 0 = cafe/pasticceria, 1 = grocer/alimentari, 2 = workshop/bottega.
function addShopDisplayBay(b, p, faceX, dir, yFloor, bayY, bayH, bz, bayW, shopType, isLit, { wood, trim, brass, darkRecess, tint, mult }) {
  const z0 = bz - bayW * 0.5;
  const z1 = bz + bayW * 0.5;
  const bulkTop = yFloor + 0.61;
  const winBot = bulkTop + 0.02;
  const winTop = yFloor + bayH - 0.09;
  const winH = Math.max(0.8, winTop - winBot);
  const winZ0 = z0 + 0.05;
  const winZ1 = z1 - 0.05;
  const wz = (winZ0 + winZ1) * 0.5;
  const spanW = winZ1 - winZ0;

  // Bulkhead recessed timber panel relief below the window sill.
  const bulkCol = mult(wood, 0.86);
  const bulkInset = mult(wood, 0.64);
  wallQuad(b, p, faceX + dir * 0.096, dir, yFloor + 0.06, bulkTop, z0 + 0.01, z1 - 0.01, bulkCol);
  wallQuad(b, p, faceX + dir * 0.108, dir, yFloor + 0.14, bulkTop - 0.08, z0 + 0.12, z1 - 0.12, bulkInset);

  // Dark recess backing + warm tag-5 lit backdrop (when lit) behind opaque merchandise.
  const litBackdrop = shopType === 0 ? tint(0x8d7253) : shopType === 1 ? tint(0x7c7154) : tint(0x6e716c);
  const dimBackdrop = shopType === 0 ? tint(0x3a3531) : shopType === 1 ? tint(0x343832) : tint(0x33383a);
  wallQuad(b, p, faceX + dir * 0.022, dir, winBot, winTop, z0, z1, darkRecess);
  wallQuad(b, p, faceX + dir * 0.032, dir, winBot + 0.03, winTop - 0.03, winZ0, winZ1, isLit ? litBackdrop : dimBackdrop, isLit ? 5 : null);

  if (shopType === 0) {
    // Cafe / Pasticceria: wainscot counter, lower linen curtain, pastry/bottle shelf, top valance.
    const cream = mult(trim, 0.92);
    const espresso = mult(wood, 0.58);
    const bottleA = tint(0x6b4730);
    const bottleB = tint(0x4b5c49);
    const midY = winBot + winH * 0.44;
    wallQuad(b, p, faceX + dir * 0.046, dir, winBot + 0.03, winBot + 0.30, winZ0 + 0.02, winZ1 - 0.02, espresso);
    wallQuad(b, p, faceX + dir * 0.046, dir, winBot + 0.30, midY, winZ0 + 0.04, winZ1 - 0.04, cream);
    // Upper display shelf & restrained ceramic/bottle silhouettes
    const shelfY = winBot + winH * 0.64;
    wallQuad(b, p, faceX + dir * 0.056, dir, shelfY - 0.04, shelfY + 0.02, winZ0 + 0.05, winZ1 - 0.05, mult(wood, 0.80));
    wallQuad(b, p, faceX + dir * 0.058, dir, shelfY + 0.02, shelfY + 0.24, wz - spanW * 0.30, wz - spanW * 0.16, bottleA);
    wallQuad(b, p, faceX + dir * 0.058, dir, shelfY + 0.02, shelfY + 0.19, wz - spanW * 0.04, wz + spanW * 0.09, brass);
    wallQuad(b, p, faceX + dir * 0.058, dir, shelfY + 0.02, shelfY + 0.26, wz + spanW * 0.18, wz + spanW * 0.31, bottleB);
    // Subtle dark upper valance strip
    wallQuad(b, p, faceX + dir * 0.056, dir, winTop - 0.18, winTop - 0.03, winZ0 + 0.02, winZ1 - 0.02, mult(wood, 0.66));
  } else if (shopType === 1) {
    // Grocer / Alimentari: crate counter, muted produce/olive blocks, two shelf rows.
    const crateCol = mult(wood, 0.90);
    const olive = tint(0x526342);
    const terra = tint(0x9a5d42);
    const ochre = tint(0xb08b4c);
    wallQuad(b, p, faceX + dir * 0.046, dir, winBot + 0.03, winBot + 0.34, winZ0 + 0.03, winZ1 - 0.03, crateCol);
    wallQuad(b, p, faceX + dir * 0.056, dir, winBot + 0.34, winBot + 0.54, winZ0 + 0.08, wz - 0.04, olive);
    wallQuad(b, p, faceX + dir * 0.056, dir, winBot + 0.34, winBot + 0.52, wz + 0.04, winZ1 - 0.08, terra);
    // Two slender shelf bars with jars/tins
    const s1Y = winBot + winH * 0.48;
    const s2Y = winBot + winH * 0.72;
    wallQuad(b, p, faceX + dir * 0.046, dir, s1Y - 0.035, s1Y + 0.015, winZ0 + 0.05, winZ1 - 0.05, mult(wood, 0.72));
    wallQuad(b, p, faceX + dir * 0.046, dir, s2Y - 0.035, s2Y + 0.015, winZ0 + 0.05, winZ1 - 0.05, mult(wood, 0.72));
    wallQuad(b, p, faceX + dir * 0.058, dir, s1Y + 0.015, s1Y + 0.21, wz - spanW * 0.32, wz - spanW * 0.14, ochre);
    wallQuad(b, p, faceX + dir * 0.058, dir, s1Y + 0.015, s1Y + 0.23, wz + spanW * 0.10, wz + spanW * 0.28, olive);
    wallQuad(b, p, faceX + dir * 0.058, dir, s2Y + 0.015, s2Y + 0.20, wz - spanW * 0.26, wz - spanW * 0.08, terra);
    wallQuad(b, p, faceX + dir * 0.058, dir, s2Y + 0.015, s2Y + 0.19, wz + spanW * 0.14, wz + spanW * 0.30, ochre);
  } else {
    // Workshop / Bottega: dark workbench, hanging frame/tool panels, muted vessel shelf.
    const bench = mult(wood, 0.60);
    const board = tint(0x474f4c);
    const clay = tint(0x8e6f56);
    const slate = tint(0x526167);
    wallQuad(b, p, faceX + dir * 0.046, dir, winBot + 0.03, winBot + 0.42, winZ0 + 0.03, winZ1 - 0.03, bench);
    // Two framed tool/print panels silhouetted against the softly lit wall
    const pBot = winBot + winH * 0.46;
    const pTop = winTop - 0.20;
    wallQuad(b, p, faceX + dir * 0.048, dir, pBot, pTop, wz - spanW * 0.34, wz - spanW * 0.08, board);
    wallQuad(b, p, faceX + dir * 0.048, dir, pBot + 0.08, pTop - 0.04, wz + spanW * 0.08, wz + spanW * 0.34, slate);
    wallQuad(b, p, faceX + dir * 0.058, dir, winBot + 0.42, winBot + 0.64, wz - spanW * 0.18, wz - spanW * 0.02, clay);
    wallQuad(b, p, faceX + dir * 0.058, dir, winBot + 0.42, winBot + 0.60, wz + spanW * 0.12, wz + spanW * 0.28, mult(wood, 0.85));
  }

  // Crisp exterior timber mullions & transom rail in front of interior layers.
  const mulCol = mult(wood, 0.72);
  wallQuad(b, p, faceX + dir * 0.074, dir, winBot, winTop, wz - 0.035, wz + 0.035, mulCol);
  const transomY = winTop - winH * 0.28;
  wallQuad(b, p, faceX + dir * 0.076, dir, transomY - 0.03, transomY + 0.03, winZ0, winZ1, mulCol);
  if (shopType === 2 && spanW > 1.35) {
    const lowRailY = winBot + winH * 0.36;
    wallQuad(b, p, faceX + dir * 0.076, dir, lowRailY - 0.025, lowRailY + 0.025, winZ0, winZ1, mulCol);
  }
}

// Recessed door framing, raised timber panels & stone lintel hood (door anchor unchanged).
function addDoorPanelsAndLintel(b, p, faceX, dir, yFloor, doorZ, dw, doorH, outerDoorOffset, trim, stone, wood, mult) {
  const panelCol = mult(wood, 0.70);
  const pFx = faceX + dir * (outerDoorOffset + 0.014);
  // Lower and upper recessed-look timber panels
  wallQuad(b, p, pFx, dir, yFloor + 0.24, yFloor + doorH * 0.42, doorZ - dw * 0.30, doorZ + dw * 0.30, panelCol);
  wallQuad(b, p, pFx, dir, yFloor + doorH * 0.50, yFloor + doorH * 0.88, doorZ - dw * 0.30, doorZ + dw * 0.30, panelCol);
  // Subtle recessed jamb shadow cheeks
  const jambCol = mult(stone, 0.68);
  const jIn = faceX + dir * 0.008;
  const jOut = faceX + dir * outerDoorOffset;
  for (const sgn of [-1, 1]) {
    const jz = doorZ + sgn * (dw * 0.5 + 0.015);
    if (sgn * dir < 0) {
      b.face(p(jIn, yFloor + 0.16, jz), p(jOut, yFloor + 0.16, jz), p(jOut, yFloor + doorH + 0.04, jz), p(jIn, yFloor + doorH + 0.04, jz), jambCol);
    } else {
      b.face(p(jOut, yFloor + 0.16, jz), p(jIn, yFloor + 0.16, jz), p(jIn, yFloor + doorH + 0.04, jz), p(jOut, yFloor + doorH + 0.04, jz), jambCol);
    }
  }
  // Stone lintel drip cap above the door opening
  wallQuad(b, p, faceX + dir * (outerDoorOffset + 0.042), dir, yFloor + doorH + 0.28, yFloor + doorH + 0.42, doorZ - dw * 0.62, doorZ + dw * 0.62, trim, true);
}

// Break up oversized uphill stone foundations with a rusticated course & cellar vent.
function addPlinthVentAndCourse(b, p, s, stone, darkRecess, iron, mult) {
  const plinthH = Math.max(0.45, s.yFloor - s.yBase + 0.18);
  if (plinthH < 1.15) return 0;
  const pw = s.w * 0.5 + 0.22;
  const pd = s.d * 0.5 + 0.22;
  const courseY = s.yBase + plinthH * 0.54;
  const courseCol = mult(stone, 0.78);
  // Subtle horizontal mortar/shadow course on road-facing front & both side faces.
  wallQuad(b, p, -pw - 0.014, -1, courseY - 0.04, courseY + 0.04, -pd, pd, courseCol);
  sideQuad(b, p, pd + 0.014, 1, courseY - 0.04, courseY + 0.04, -pw, pw, courseCol);
  sideQuad(b, p, -pd - 0.014, -1, courseY - 0.04, courseY + 0.04, -pw, pw, courseCol);
  if (plinthH < 1.35) return 0;

  let vents = 0;
  const ventY0 = s.yBase + plinthH * 0.42;
  const ventY1 = Math.min(s.yFloor - 0.18, ventY0 + 0.52);
  if (ventY1 - ventY0 >= 0.30) {
    // Front cellar vent (offset away from front door anchor)
    const vz = s.d * 0.24;
    wallQuad(b, p, -pw - 0.018, -1, ventY0, ventY1, vz - 0.44, vz + 0.44, darkRecess);
    wallQuad(b, p, -pw - 0.028, -1, ventY0, ventY1, vz - 0.15, vz - 0.11, iron);
    wallQuad(b, p, -pw - 0.028, -1, ventY0, ventY1, vz + 0.11, vz + 0.15, iron);
    wallQuad(b, p, -pw - 0.032, -1, ventY1, ventY1 + 0.09, vz - 0.52, vz + 0.52, mult(stone, 1.06), true);
    vents++;
    // Approaching south side cellar vent
    const vx = -s.w * 0.12;
    sideQuad(b, p, pd + 0.018, 1, ventY0, ventY1, vx - 0.44, vx + 0.44, darkRecess);
    sideQuad(b, p, pd + 0.028, 1, ventY0, ventY1, vx - 0.15, vx - 0.11, iron);
    sideQuad(b, p, pd + 0.028, 1, ventY0, ventY1, vx + 0.11, vx + 0.15, iron);
    sideQuad(b, p, pd + 0.032, 1, ventY1, ventY1 + 0.09, vx - 0.52, vx + 0.52, mult(stone, 1.06), true);
    vents++;
  }
  return vents;
}

// Alternating stone quoins wrapping the approaching front-south corner edge.
function addCornerQuoins(b, p, s, stone, trim) {
  const faceX = -s.w * 0.5;
  const fz = s.d * 0.5;
  const topY = s.yFloor + s.h - 0.25;
  const col = trim;
  const levels = s.floors >= 4 ? 4 : 3;
  for (let i = 0; i < levels; i++) {
    const qy = mix(s.yFloor + 0.55, topY - 0.35, (i + 0.5) / levels);
    const len = i % 2 === 0 ? 0.52 : 0.34;
    wallQuad(b, p, faceX - 0.018, -1, qy - 0.19, qy + 0.19, fz - len, fz + 0.01, i % 2 === 0 ? stone : col, true);
    sideQuad(b, p, fz + 0.018, 1, qy - 0.19, qy + 0.19, faceX - 0.01, faceX + len, i % 2 === 0 ? stone : col, true);
  }
}

// Slim coastal rainwater downspout running down the approaching south gable corner.
function addDrainpipe(b, p, lx, fz, dirZ, yBot, yTop, iron, mult) {
  const r = 0.048;
  const zNear = fz + dirZ * 0.03;
  const zFar = fz + dirZ * 0.11;
  const pipeDark = mult(iron, 0.84);
  sideQuad(b, p, zFar, dirZ, yBot, yTop, lx - r, lx + r, iron);
  if (dirZ > 0) {
    b.face(p(lx - r, yBot, zNear), p(lx - r, yBot, zFar), p(lx - r, yTop, zFar), p(lx - r, yTop, zNear), pipeDark);
    b.face(p(lx + r, yBot, zFar), p(lx + r, yBot, zNear), p(lx + r, yTop, zNear), p(lx + r, yTop, zFar), pipeDark);
  } else {
    b.face(p(lx - r, yBot, zFar), p(lx - r, yBot, zNear), p(lx - r, yTop, zNear), p(lx - r, yTop, zFar), pipeDark);
    b.face(p(lx + r, yBot, zNear), p(lx + r, yBot, zFar), p(lx + r, yTop, zFar), p(lx + r, yTop, zNear), pipeDark);
  }
  // Upper collector hopper & mid wall strap collar
  sideQuad(b, p, zFar + dirZ * 0.02, dirZ, yTop - 0.24, yTop, lx - 0.11, lx + 0.11, mult(iron, 1.08));
  const yMid = (yBot + yTop) * 0.52;
  sideQuad(b, p, zFar + dirZ * 0.015, dirZ, yMid - 0.04, yMid + 0.04, lx - 0.08, lx + 0.08, mult(iron, 0.72));
}

// Recessed attic/loft vent window centered inside pitched roof gable triangles.
function addGableAtticVent(b, p, s, dirZ, topY, peak, trim, darkRecess, glass, stone, lit) {
  const fz = dirZ * (s.d * 0.5);
  const availH = peak - topY - 0.12;
  if (availH < 0.95) return false;
  const vy = topY + availH * 0.42;
  const vw = 0.62, vh = Math.min(0.84, availH * 0.52);
  sideQuad(b, p, fz + dirZ * 0.016, dirZ, vy - vh * 0.5 - 0.08, vy + vh * 0.5 + 0.08, -vw * 0.5 - 0.08, vw * 0.5 + 0.08, trim);
  sideQuad(b, p, fz + dirZ * 0.026, dirZ, vy - vh * 0.5, vy + vh * 0.5, -vw * 0.5, vw * 0.5, darkRecess);
  sideQuad(b, p, fz + dirZ * 0.036, dirZ, vy - vh * 0.40, vy + vh * 0.40, -vw * 0.40, vw * 0.40, glass, lit ? 5 : null);
  sideQuad(b, p, fz + dirZ * 0.044, dirZ, vy - vh * 0.42, vy + vh * 0.42, -0.022, 0.022, trim);
  sideQuad(b, p, fz + dirZ * 0.048, dirZ, vy - vh * 0.5 - 0.11, vy - vh * 0.5 - 0.03, -vw * 0.5 - 0.12, vw * 0.5 + 0.12, stone, true);
  return true;
}

// Sloped gable bargeboard trim & restrained road-facing eave rafter tails.
function addPitchedEaveDetails(b, p, s, a, l, eave, peak, wood, mult) {
  const bargeCol = mult(wood, 0.78);
  const bandH = 0.17;
  for (const dirZ of [-1, 1]) {
    const fz = dirZ * l;
    if (dirZ > 0) {
      b.face(p(-a, eave - bandH, fz), p(0, peak - bandH, fz), p(0, peak, fz), p(-a, eave, fz), bargeCol);
      b.face(p(0, peak - bandH, fz), p(a, eave - bandH, fz), p(a, eave, fz), p(0, peak, fz), mult(bargeCol, 0.88));
    } else {
      b.face(p(0, peak - bandH, fz), p(-a, eave - bandH, fz), p(-a, eave, fz), p(0, peak, fz), bargeCol);
      b.face(p(a, eave - bandH, fz), p(0, peak - bandH, fz), p(0, peak, fz), p(a, eave, fz), mult(bargeCol, 0.88));
    }
  }
  // Four compact rafter tails under the overhanging front (-X) road-facing eave.
  const fx0 = -s.w * 0.5;
  const fx1 = -a + 0.04;
  const tailY = eave - 0.16;
  const halfT = 0.045;
  for (let i = 0; i < 4; i++) {
    const rz = mix(-s.d * 0.42, s.d * 0.42, i / 3);
    b.face(p(fx0, tailY, rz - halfT), p(fx1, tailY, rz - halfT), p(fx1, tailY + 0.12, rz - halfT), p(fx0, tailY + 0.12, rz - halfT), bargeCol);
    b.face(p(fx1, tailY, rz + halfT), p(fx0, tailY, rz + halfT), p(fx0, tailY + 0.12, rz + halfT), p(fx1, tailY + 0.12, rz + halfT), bargeCol);
    b.face(p(fx0, tailY, rz + halfT), p(fx1, tailY, rz + halfT), p(fx1, tailY, rz - halfT), p(fx0, tailY, rz - halfT), mult(bargeCol, 0.72));
  }
}

function addHighBuilding(b, s, { box, tint, mult, h2 }, stats = null, signBatch=null, shopSignage=[]) {
  const wall = tint(s.wallColor);
  const trim = tint(0xe2dac9);
  const stone = tint(0xa79e8e);
  const roof = tint(s.roofColor);
  const roofDark = mult(roof, 0.76);
  const shutter = tint(s.shutterColor);
  const awning = tint(s.awningColor);
  const awningAlt = tint(s.awningAltColor || 0xebe4d4);
  const signCol = tint(s.signColor || 0x274c45);
  const darkRecess = tint(0x2d3738);
  const glass = tint(0x5d747a);
  const iron = tint(0x3a403e);
  const wood = tint(0x69503b);
  const brass = tint(0xc8a45c);
  const terra = tint(0xa9674a);
  const leaf = tint(0x4c6e46);
  const petal = tint(0xc9655c);
  const p = (lx, ly, lz) => [s.x + lx * s.co + lz * s.si, ly, s.z - lx * s.si + lz * s.co];
  const bx = (lx, cy, lz, w, h, d, col, tag = false) => {
    const q = p(lx, cy, lz);
    box(b, q[0], q[1], q[2], w, h, d, col, s.angle, tag);
  };

  // 1. Founded stone plinth / basement skirt seated down into the hillside.
  const plinthH = Math.max(0.45, s.yFloor - s.yBase + 0.18);
  bx(0, s.yBase + plinthH * 0.5, 0, s.w + 0.44, plinthH, s.d + 0.44, stone, true);
  // Subtle moulded water-table belt at floor datum.
  bx(0, s.yFloor + 0.12, 0, s.w + 0.24, 0.24, s.d + 0.24, trim, true);

  // 2. Main stucco/stone facade massing using existing plaster UV (tag 3).
  bx(0, s.yFloor + s.h * 0.5, 0, s.w, s.h, s.d, wall, 3);

  // Break up oversized uphill stone foundations and add approaching corner quoins.
  const pv = addPlinthVentAndCourse(b, p, s, stone, darkRecess, iron, mult);
  if (stats && pv) stats.plinthVents += pv;
  if (s.row === 0) {
    addCornerQuoins(b, p, s, stone, trim);
    if (stats) stats.quoinedCorners++;
  }

  // Subtle lower dado plaster band for coastal village street rhythm.
  if (s.shop) {
    bx(0, s.yFloor + 0.58, 0, s.w + 0.06, 0.88, s.d + 0.06, mult(wall, 0.87), 3);
  }
  // Restrained horizontal string course separating ground shopfront from upper floors.
  bx(0, s.yFloor + s.floorH, 0, s.w + 0.24, 0.22, s.d + 0.24, trim);
  // Crisp shadow soffit beneath string course across visible side faces.
  const beltShadowY = s.yFloor + s.floorH - 0.14;
  sideQuad(b, p, s.d * 0.5 + 0.015, 1, beltShadowY - 0.04, beltShadowY + 0.03, -s.w * 0.5, s.w * 0.5, mult(wall, 0.70));
  sideQuad(b, p, -s.d * 0.5 - 0.015, -1, beltShadowY - 0.04, beltShadowY + 0.03, -s.w * 0.5, s.w * 0.5, mult(wall, 0.70));

  // 3. Road-facing ground-floor recessed shopfront bays with striped awnings & signs.
  const faceX = -s.w * 0.5;
  const shopType = (s.seed + (s.id === -21 ? 1 : 0)) % 3;
  const shopIndex=shopLabelIndex(shopType,s.seed);
  if (s.shop) {
    const bayCount = s.d > 12.8 ? 3 : 2;
    const span = s.d - 1.5;
    const bayW = Math.min(3.1, span / bayCount - 0.72);
    const bayH = 2.48;
    const bayY = s.yFloor + bayH * 0.5;
    for (let i = 0; i < bayCount; i++) {
      const bz = -span * 0.5 + span * (i + 0.5) / bayCount;
      const isLit = h2(s.seed, i, 5301) > 0.26;
      const isDoor = i === 0;
      // Outer stone pilaster frame
      bx(faceX - 0.09, bayY, bz - bayW * 0.5 - 0.14, 0.20, bayH + 0.14, 0.24, trim, true);
      bx(faceX - 0.09, bayY, bz + bayW * 0.5 + 0.14, 0.20, bayH + 0.14, 0.24, trim, true);
      bx(faceX - 0.09, s.yFloor + bayH + 0.12, bz, 0.22, 0.22, bayW + 0.54, trim, true);
      if (isDoor) {
        // Believable recessed entrance with timber door, brass handle, stone step & lit transom.
        const dw = Math.min(1.06, bayW * 0.44);
        const sideW = bayW - dw - 0.10;
        const doorZ = bz - bayW * 0.5 + dw * 0.5 + 0.04;
        const winZ = bz + bayW * 0.5 - sideW * 0.5;
        wallQuad(b, p, faceX - 0.022, -1, s.yFloor + 0.04, s.yFloor + bayH - 0.04, bz - bayW * 0.5, bz + bayW * 0.5, darkRecess);
        bx(faceX - 0.05, s.yFloor + 1.06, doorZ, 0.08, 2.08, dw, wood);
        addDoorPanelsAndLintel(b, p, faceX, -1, s.yFloor, doorZ, dw, 2.08, 0.09, trim, stone, wood, mult);
        bx(faceX - 0.10, s.yFloor + 1.02, doorZ + dw * 0.30, 0.045, 0.11, 0.055, brass);
        wallQuad(b, p, faceX - 0.068, -1, s.yFloor + 2.11, s.yFloor + 2.41, doorZ - dw * 0.45, doorZ + dw * 0.45, glass, isLit ? 5 : null);
        wallQuad(b, p, faceX - 0.080, -1, s.yFloor + 2.11, s.yFloor + 2.41, doorZ - 0.022, doorZ + 0.022, mult(wood, 0.72));
        bx(faceX - 0.28, s.yFloor + 0.09, doorZ, 0.50, 0.18, dw + 0.34, stone, true);
        if (stats) {
          stats.doorsEnriched++;
          if (isLit) stats.litPanes++;
        }
        if (sideW > 0.55) {
          addShopDisplayBay(b, p, faceX, -1, s.yFloor, bayY, bayH, winZ, sideW, shopType, isLit, { wood, trim, brass, darkRecess, tint, mult });
          if (stats) {
            const key = shopType === 0 ? 'cafe' : shopType === 1 ? 'grocer' : 'workshop';
            stats.shopDisplays[key]++;
            stats.shopDisplays.total++;
            if (isLit) stats.litPanes++;
          }
        }
      } else {
        // Layered cafe / grocer / workshop interior display with mullions & bulkhead panel
        addShopDisplayBay(b, p, faceX, -1, s.yFloor, bayY, bayH, bz, bayW, shopType, isLit, { wood, trim, brass, darkRecess, tint, mult });
        if (stats) {
          const key = shopType === 0 ? 'cafe' : shopType === 1 ? 'grocer' : 'workshop';
          stats.shopDisplays[key]++;
          stats.shopDisplays.total++;
          if (isLit) stats.litPanes++;
        }
      }
      // Striped canvas awning on most storefront bays for strong Camogli/Boccadasse rhythm.
      if ((i + s.seed) % 3 !== 2 || bayCount === 2) {
        const awCol = i === 1 ? mult(awning, 0.92) : awning;
        const az0 = bz - bayW * 0.5 - 0.10;
        const az1 = bz + bayW * 0.5 + 0.10;
        addStripedAwning(b, p, faceX, -1, s.yFloor + bayH + 0.08, az0, az1, 1.06, 0.46, awCol, awningAlt, mult);
        addAwningBrackets(b, p, faceX, -1, s.yFloor + bayH + 0.08, az0, az1, 1.06, 0.46, iron);
        if (stats) stats.awningBrackets++;
      }
      // Fascia signboard above the middle or primary storefront bay.
      if (i === Math.floor(bayCount * 0.5)) {
        const sy = s.yFloor + bayH + 0.46;
        bx(faceX - 0.10, sy, bz, 0.09, 0.36, Math.min(2.6, bayW + 0.2), signCol);
        bx(faceX - 0.15, sy, bz, 0.03, 0.05, Math.min(2.1, bayW * 0.78), trim);
        addFasciaLabel(signBatch,shopSignage,s,p,faceX,sy,bz,Math.min(2.6,bayW+.2),shopIndex);
      }
    }
    // Projecting perpendicular bracket blade sign visible straight down C1 at 30-40 km/h.
    addBladeSign(bx, faceX, -1, s.yFloor + 2.86, -span * 0.42, signCol, trim, iron, s.seed);
    addBladeLabels(signBatch,shopSignage,s,p,faceX,-1,s.yFloor+2.86,-span*.42,shopIndex);
  } else {
    // Ground-floor residential door + stone stoop + side windows.
    bx(faceX - 0.06, s.yFloor + 1.12, -s.d * 0.16, 0.10, 2.24, 1.06, wood);
    addDoorPanelsAndLintel(b, p, faceX, -1, s.yFloor, -s.d * 0.16, 1.06, 2.24, 0.11, trim, stone, wood, mult);
    bx(faceX - 0.12, s.yFloor + 1.05, -s.d * 0.16 + 0.32, 0.045, 0.11, 0.055, brass);
    bx(faceX - 0.28, s.yFloor + 0.10, -s.d * 0.16, 0.54, 0.22, 1.44, stone, true);
    if (stats) stats.doorsEnriched++;
    for (const wz of [s.d * 0.18, -s.d * 0.36]) {
      const wy = s.yFloor + 1.60;
      bx(faceX - 0.05, wy, wz, 0.10, 1.24, 1.04, trim);
      wallQuad(b, p, faceX - 0.108, -1, wy - 0.52, wy + 0.52, wz - 0.42, wz + 0.42, glass);
      wallQuad(b, p, faceX - 0.118, -1, wy - 0.52, wy + 0.52, wz - 0.025, wz + 0.025, trim);
      bx(faceX - 0.11, wy - 0.57, wz, 0.22, 0.09, 1.14, trim);
      addFlowerBox(bx, faceX, -1, wy - 0.47, wz, terra, leaf, petal, true);
    }
  }

  // 4. Upper-floor restrained windows with shutters, flower boxes & occasional balconies.
  const winCols = s.d > 13.0 ? 4 : 3;
  const winSpan = s.d - 2.2;
  for (let f = 1; f < s.floors; f++) {
    const wy = s.yFloor + s.floorH + (f - 1) * s.upperH + 1.42;
    const isBalconyFloor = s.balcony && f === 1;
    for (let i = 0; i < winCols; i++) {
      const wz = -winSpan * 0.5 + winSpan * i / Math.max(1, winCols - 1);
      const ww = 0.92, wh = isBalconyFloor && i === 1 ? 1.85 : 1.18;
      const wcy = isBalconyFloor && i === 1 ? wy - 0.30 : wy;
      const isLit = h2(s.seed, f * 17 + i, 5311) > 0.52;
      const windowStyle = Math.floor(h2(s.seed, f * 53 + i, 5391) * 3) % 3;
      addInsetUpperWindow(b, p, faceX, -1, wcy, wz, ww, wh, trim, glass, mult, isLit, windowStyle);
      if (stats && isLit) stats.litPanes++;
      bx(faceX - 0.14, wcy - wh * 0.54, wz, 0.22, 0.09, ww + 0.26, trim, true);
      // Shutters on sides + selective horizontal louvers on visible front windows
      for (const side of [-1, 1]) {
        bx(faceX - 0.10, wcy, wz + side * (ww * 0.5 + 0.24), 0.055, wh + 0.04, 0.32, shutter);
      }
      if (s.row === 0 && f <= 2 && (f === 1 || (i + s.seed) % 2 === 0)) {
        addShutterLouvers(b, p, faceX, -1, wcy, wz, ww, wh, shutter, mult);
        // Stone lintel drip cap & subtle sill shadow on louvered road-facing windows
        wallQuad(b, p, faceX - 0.128, -1, wcy + wh * 0.5 + 0.09, wcy + wh * 0.5 + 0.19, wz - ww * 0.5 - 0.18, wz + ww * 0.5 + 0.18, stone, true);
        wallQuad(b, p, faceX - 0.108, -1, wcy - wh * 0.54 - 0.09, wcy - wh * 0.54 - 0.04, wz - ww * 0.5 - 0.12, wz + ww * 0.5 + 0.12, mult(wall, 0.72));
        if (stats) stats.louveredWindows++;
      }
      // Projecting stone balcony with slim iron balustrade on select 2nd-floor bays
      if (isBalconyFloor && (i === 1 || (winCols === 4 && i === 2))) {
        const bw = 2.05, bd = 0.88, by = wy - 1.24;
        bx(faceX - bd * 0.5, by, wz, bd, 0.18, bw, stone, true);
        addBalconyCorbels(b, p, faceX, -1, by - 0.09, wz, bw, bd, stone, mult);
        if (stats) stats.balconyCorbels++;
        bx(faceX - bd + 0.05, by + 0.92, wz, 0.06, 0.06, bw, iron);
        for (const bz of [-bw * 0.45, -bw * 0.22, 0, bw * 0.22, bw * 0.45]) {
          bx(faceX - bd + 0.05, by + 0.48, wz + bz, 0.045, 0.86, 0.045, iron);
        }
        for (const side of [-1, 1]) {
          bx(faceX - bd * 0.5, by + 0.92, wz + side * (bw * 0.5 - 0.04), bd, 0.06, 0.06, iron);
        }
        if (i === 1) addFlowerBox(bx, faceX - bd + 0.18, -1, by + 0.20, wz + 0.42, terra, leaf, petal, true);
      } else if (f === 1 && (i + s.seed) % 3 === 0) {
        addFlowerBox(bx, faceX, -1, wcy - wh * 0.54 + 0.12, wz, terra, leaf, petal, (i + s.seed) % 2 === 0);
      }
    }
    // Restrained side-return windows so buildings read three-dimensionally at angles.
    for (const sideZ of [-1, 1]) {
      const sz = sideZ * (s.d * 0.5);
      const sx = -s.w * 0.18;
      const sideLit = h2(s.seed, f * 31 + (sideZ > 0 ? 7 : 3), 5361) > 0.58;
      bx(sx, wy, sz + sideZ * 0.05, 0.96, 1.24, 0.10, trim);
      sideQuad(b, p, sz + sideZ * 0.108, sideZ, wy - 0.52, wy + 0.52, sx - 0.39, sx + 0.39, darkRecess);
      sideQuad(b, p, sz + sideZ * 0.116, sideZ, wy - 0.46, wy + 0.46, sx - 0.34, sx + 0.34, glass, sideLit ? 5 : null);
      sideQuad(b, p, sz + sideZ * 0.126, sideZ, wy - 0.50, wy + 0.50, sx - 0.024, sx + 0.024, trim);
      sideQuad(b, p, sz + sideZ * 0.132, sideZ, wy - 0.62, wy - 0.54, sx - 0.54, sx + 0.54, stone, true);
      if (stats) {
        stats.sideWindows++;
        if (sideLit) stats.litPanes++;
      }
      if (sideZ > 0 && s.row === 0) {
        // Flanking shutters on prominent approaching south side/gable end
        sideQuad(b, p, sz + 0.095, 1, wy - 0.52, wy + 0.52, sx - 0.78, sx - 0.49, shutter);
        sideQuad(b, p, sz + 0.095, 1, wy - 0.52, wy + 0.52, sx + 0.49, sx + 0.78, shutter);
      }
      // Second narrower secondary window on wide road-facing side faces to break blank expanses
      if (s.row === 0 && s.w >= 8.2 && (sideZ > 0 || f === 1)) {
        const sx2 = s.w * 0.22;
        const lit2 = h2(s.seed, f * 43 + (sideZ > 0 ? 11 : 5), 5371) > 0.64;
        sideQuad(b, p, sz + sideZ * 0.016, sideZ, wy - 0.56, wy + 0.56, sx2 - 0.34, sx2 + 0.34, trim);
        sideQuad(b, p, sz + sideZ * 0.026, sideZ, wy - 0.46, wy + 0.46, sx2 - 0.26, sx2 + 0.26, darkRecess);
        sideQuad(b, p, sz + sideZ * 0.036, sideZ, wy - 0.40, wy + 0.40, sx2 - 0.21, sx2 + 0.21, glass, lit2 ? 5 : null);
        sideQuad(b, p, sz + sideZ * 0.046, sideZ, wy - 0.022, wy + 0.022, sx2 - 0.24, sx2 + 0.24, trim);
        sideQuad(b, p, sz + sideZ * 0.052, sideZ, wy - 0.60, wy - 0.52, sx2 - 0.40, sx2 + 0.40, stone, true);
        if (stats) {
          stats.sideWindows++;
          if (lit2) stats.litPanes++;
        }
      }
    }
  }

  // Coastal rainwater drainpipe along the approaching south gable corner.
  if (s.row === 0) {
    addDrainpipe(b, p, -s.w * 0.5 + 0.20, s.d * 0.5, 1, s.yFloor + 0.14, s.yFloor + s.h + 0.08, iron, mult);
    if (stats) stats.drainpipes++;
  }

  // The chunk -20 service street views the rear of the central block.
  // Upgrade these rear facades into lived-in village lane storefronts with
  // shallow awnings (<= 0.88m, clear of the branch corridor), signs & flower boxes.
  if (s.id === TOWN_BRANCH_CHUNK_ID && s.row === 0) {
    const rear = s.w * 0.5;
    for (let f = 0; f < s.floors; f++) {
      const y = s.yFloor + (f === 0 ? 1.6 : s.floorH + (f - 1) * s.upperH + 1.42);
      for (const zz of [-s.d * 0.27, s.d * 0.27]) {
        const lit = h2(s.seed, f + Math.round(zz * 4), 5344) > 0.58;
        const windowStyle = Math.floor(h2(s.seed, f * 47 + Math.round(zz * 4), 5392) * 3) % 3;
        addInsetUpperWindow(b, p, rear, 1, y, zz, 0.87, 1.06, trim, glass, mult, lit, windowStyle);
        bx(rear + 0.13, y - 0.67, zz, 0.23, 0.09, 1.20, stone, true);
        bx(rear + 0.09, y, zz - 0.69, 0.05, 1.09, 0.29, shutter);
        bx(rear + 0.09, y, zz + 0.69, 0.05, 1.09, 0.29, shutter);
        if (f === 1 && zz > 0) {
          addFlowerBox(bx, rear, 1, y - 0.52, zz, terra, leaf, petal, true);
        }
      }
    }
    // Village lane entrance door, stone step, shallow striped awning & blade sign.
    bx(rear + 0.035, s.yFloor + 1.05, 0, 0.09, 2.10, 0.94, wood);
    addDoorPanelsAndLintel(b, p, rear, 1, s.yFloor, 0, 0.94, 2.10, 0.08, trim, stone, wood, mult);
    bx(rear + 0.085, s.yFloor + 1.06, -0.31, 0.035, 0.06, 0.07, brass);
    bx(rear + 0.06, s.yFloor + 2.26, 0, 0.05, 0.28, 0.86, glass, 5);
    bx(rear + 0.24, s.yFloor + 0.09, 0, 0.44, 0.18, 1.32, stone, true);
    if (stats) {
      stats.doorsEnriched++;
      stats.litPanes++;
    }
    if (s.shop) {
      const rAz0 = -s.d * 0.42;
      const rAz1 = -s.d * 0.10;
      addStripedAwning(b, p, rear, 1, s.yFloor + 2.52, rAz0, rAz1, 0.84, 0.36, awning, awningAlt, mult);
      addAwningBrackets(b, p, rear, 1, s.yFloor + 2.52, rAz0, rAz1, 0.84, 0.36, iron);
      if (stats) stats.awningBrackets++;
      addBladeSign(bx, rear, 1, s.yFloor + 2.82, s.d * 0.10, signCol, trim, iron, s.seed + 1);
      addBladeLabels(signBatch,shopSignage,s,p,rear,1,s.yFloor+2.82,s.d*.10,shopIndex);
    }
  }

  // 5. Roof variation: pitched terracotta/slate gable OR flat Mediterranean parapet.
  const topY = s.yFloor + s.h;
  if (s.roofType === 'pitched') {
    bx(0, topY + 0.06, 0, s.w + 0.30, 0.20, s.d + 0.26, trim);
    const a = s.w * 0.5 + 0.42;
    const l = s.d * 0.5 + 0.38;
    const eave = topY + 0.14;
    const peak = topY + 1.52 + Math.min(s.w * 0.14, 0.65);
    const rise = Math.hypot(a, peak - eave) * 0.5;
    b.mappedFace([p(-a, eave, -l), p(0, peak, -l), p(0, peak, l), p(-a, eave, l)], roof, [[0, 0], [0, rise], [l, rise], [l, 0]], 4);
    b.mappedFace([p(0, peak, -l), p(a, eave, -l), p(a, eave, l), p(0, peak, l)], roofDark, [[0, rise], [0, 0], [l, 0], [l, rise]], 4);
    b.tri(p(-s.w * 0.5, topY, -s.d * 0.5), p(0, peak - 0.08, -s.d * 0.5), p(s.w * 0.5, topY, -s.d * 0.5), wall, { plane: 'xy', scale: 1, tag: 3 });
    b.tri(p(s.w * 0.5, topY, s.d * 0.5), p(0, peak - 0.08, s.d * 0.5), p(-s.w * 0.5, topY, s.d * 0.5), wall, { plane: 'xy', scale: 1, tag: 3 });
    // Gable attic vents & sloped bargeboard/eave rafter details
    for (const dirZ of [-1, 1]) {
      const gLit = h2(s.seed, dirZ > 0 ? 73 : 71, 5381) > 0.72;
      if (addGableAtticVent(b, p, s, dirZ, topY, peak, trim, darkRecess, glass, stone, gLit) && stats) {
        stats.gableVents++;
        if (gLit) stats.litPanes++;
      }
    }
    if (s.row === 0) {
      addPitchedEaveDetails(b, p, s, a, l, eave, peak, wood, mult);
      if (stats) stats.eaveDetails++;
    }
    bx(0, peak, 0, 0.16, 0.14, l * 2, roofDark);
    // Modest masonry chimney stack
    const chz = (h2(s.seed, 9, 5321) - 0.5) * s.d * 0.48;
    bx(s.w * 0.20, peak + 0.25, chz, 0.62, 1.35, 0.68, wall, 3);
    bx(s.w * 0.20, peak + 0.96, chz, 0.78, 0.14, 0.84, stone, true);
  } else {
    // Flat coastal parapet roof with coping stone & recessed deck
    const parH = 0.72;
    const parT = 0.34;
    bx(0, topY + 0.08, 0, s.w + 0.34, 0.24, s.d + 0.34, trim);
    bx(-s.w * 0.5 + parT * 0.5, topY + parH * 0.5, 0, parT, parH, s.d, wall, 3);
    bx(s.w * 0.5 - parT * 0.5, topY + parH * 0.5, 0, parT, parH, s.d, wall, 3);
    bx(0, topY + parH * 0.5, -s.d * 0.5 + parT * 0.5, s.w, parH, parT, wall, 3);
    bx(0, topY + parH * 0.5, s.d * 0.5 - parT * 0.5, s.w, parH, parT, wall, 3);
    // Coping cap
    bx(-s.w * 0.5 + parT * 0.5, topY + parH + 0.06, 0, parT + 0.12, 0.12, s.d + 0.12, stone, true);
    bx(s.w * 0.5 - parT * 0.5, topY + parH + 0.06, 0, parT + 0.12, 0.12, s.d + 0.12, stone, true);
    bx(0, topY + parH + 0.06, -s.d * 0.5 + parT * 0.5, s.w + 0.12, 0.12, parT + 0.12, stone, true);
    bx(0, topY + parH + 0.06, s.d * 0.5 - parT * 0.5, s.w + 0.12, 0.12, parT + 0.12, stone, true);
    // Recessed gravel/tar roof slab
    bx(0, topY + 0.16, 0, s.w - parT * 2, 0.12, s.d - parT * 2, mult(stone, 0.72));
  }
}

function addSidewalk(b, stations, mobile, { roadX, surface, tint, mult }) {
  if (mobile) stations=stations.filter((p,i)=>i%2===0||i===stations.length-1);
  if (stations.length < 2) return;
  const pave = tint(0xb7b0a2);
  const curb = tint(0x9b9487);
  const lift = 0.12;
  const curbH = 0.16;
  for (let i = 0; i < stations.length - 1; i++) {
    const a = stations[i], c = stations[i + 1];
    if (Math.abs(c.z - a.z) > (mobile ? 6.5 : 3.5)) continue;
    const rxa = roadX(a.z), rxc = roadX(c.z);
    const yaLo = surface(rxa + a.lo, a.z) + lift;
    const yaHi = surface(rxa + a.hi, a.z) + lift;
    const ycLo = surface(rxc + c.lo, c.z) + lift;
    const ycHi = surface(rxc + c.hi, c.z) + lift;
    if (![yaLo, yaHi, ycLo, ycHi].every(Number.isFinite)) continue;
    const shade = 0.94 + 0.05 * Math.sin(a.z * 0.13);
    const tag = mobile ? null : 'xz';
    // Conform each strip to the actual triangulated hillside rather than
    // interpolating only across its curb edges.
    const strips=mobile?1:6;
    for(let k=0;k<strips;k++){
      const t0=k/strips,t1=(k+1)/strips;
      const xa=rxa+mix(a.lo,a.hi,t0),xb=rxa+mix(a.lo,a.hi,t1);
      const xc=rxc+mix(c.lo,c.hi,t0),xd=rxc+mix(c.lo,c.hi,t1);
      b.face([xa,surface(xa,a.z)+lift,a.z],[xc,surface(xc,c.z)+lift,c.z],
        [xd,surface(xd,c.z)+lift,c.z],[xb,surface(xb,a.z)+lift,a.z],mult(pave,shade),tag);
    }
    // Grounded vertical curb face facing the highway shoulder
    b.face(
      [rxa + a.lo, yaLo - curbH, a.z],
      [rxc + c.lo, ycLo - curbH, c.z],
      [rxc + c.lo, ycLo, c.z],
      [rxa + a.lo, yaLo, a.z],
      mult(curb, 0.90),
      mobile ? null : 'zy'
    );
    if (!mobile) {
      // Rear retaining edge sealed down into hillside edge
      b.face(
        [rxa + a.hi, yaHi - curbH, a.z],
        [rxa + a.hi, yaHi, a.z],
        [rxc + c.hi, ycHi, c.z],
        [rxc + c.hi, ycHi - curbH, c.z],
        mult(curb, 0.85),
        'zy'
      );
    }
  }
}

/* Street furniture is planned against the actual branch geometry and lot AABBs.
   Keep every solid footprint outside the four-metre drivable corridor. */
export function planBranchFurniture(id, buildings, { roadX, surface }) {
  if (id !== TOWN_BRANCH_CHUNK_ID) return [];
  const result = [];
  const tryPlace = (kind, z, side, distance, radius) => {
    const r = sampleBranchAtZ(z);
    if (!r) return;
    const x = r.x + side * distance * r.normalX;
    const zz = r.z + side * distance * r.normalZ;
    const o = x-roadX(zz);
    if (o-radius < 8.8 || distance-radius <= 4.25) return;
    if (buildings.some(b => o+radius>b.minOff-.25 && o-radius<b.maxOff+.25 &&
        zz+radius>b.minZ-.25 && zz-radius<b.maxZ+.25)) return;
    if (result.some(b => Math.hypot(x-b.x,zz-b.z)<radius+b.radius+1.15)) return;
    if (kind==='shrub' && isInTownBranchReservedEnvelope(o,zz,radius+.15)) return;
    const y=surface(x,zz);
    if (!Number.isFinite(y) || Math.abs(surface(x+.4,zz)-surface(x-.4,zz))>.40 ||
        Math.abs(surface(x,zz+.4)-surface(x,zz-.4))>.40) return;
    result.push({kind,x,y,z:zz,o,branchZ:z,side,distance,radius,angle:r.heading,nx:r.normalX,nz:r.normalZ});
  };
  for (const [z,side] of [[-3694,1],[-3717,-1],[-3740,1],[-3763,-1],[-3786,1],[-3802,-1]]) {
    tryPlace('lamp',z,side,4.85,.25);
  }
  for (const [z,side] of [[-3728,-1],[-3751,1],[-3774,-1]]) {
    tryPlace('bench',z,side,5.65,1.22);
  }
  for (let z = -3708; z >= -3784; z -= 9) {
    for (const side of [-1, 1]) {
      if (result.filter(p => p.kind === 'shrub').length >= 5) break;
      tryPlace('shrub', z, side, 7.35, 1.12);
    }
  }
  // Lived-in service street accents strictly outside the 4.25m paved corridor.
  for (const [z, side] of [[-3700, 1], [-3722, -1], [-3744, 1], [-3766, -1], [-3790, 1]]) {
    tryPlace('planter', z, side, 5.55, 0.56);
  }
  for (const [z, side] of [[-3712, 1], [-3756, -1], [-3780, 1]]) {
    tryPlace('crates', z, side, 5.75, 0.74);
  }
  return result;
}

// Compact procedural terracotta planter with multi-tuft greenery & optional blossoms.
function addPlanterProp(b, x, y, z, angle, box, tint, hasBlossom = false) {
  const terra=tint(0xa96144), rim=tint(0xc68a66), soil=tint(0x4b3a2e);
  const leafColors=[0x3e623c,0x63834a,0x4c763f,0x73904d].map(tint);
  const petals=[0xc85857,0xda7973,0xe7b2a5].map(tint);
  const N=12;
  const p=(r,h,a)=>[x+Math.cos(a)*r,y+h,z+Math.sin(a)*r];
  // Tapered terracotta bowl, rounded lip, recessed soil. Maximum radius .36m.
  for(let j=0;j<N;j++){
    const a=angle+j/N*PI*2,c=angle+(j+1)/N*PI*2;
    b.face(p(.255,.02,a),p(.323,.48,a),p(.323,.48,c),p(.255,.02,c),terra);
    b.face(p(.323,.45,a),p(.357,.48,a),p(.357,.48,c),p(.323,.45,c),rim);
    b.face(p(.357,.48,a),p(.357,.55,a),p(.357,.55,c),p(.357,.48,c),rim);
    b.face(p(.357,.55,a),p(.302,.55,a),p(.302,.55,c),p(.357,.55,c),rim);
    b.face(p(.302,.55,a),p(.302,.51,a),p(.302,.51,c),p(.302,.55,c),terra);
    b.tri([x,y+.515,z],p(.303,.515,c),p(.303,.515,a),soil);
  }
  // Twenty-four individually shaped leaves with an actual folded midrib, not
  // a green mass of boxes. Deterministic spatial variation, max radial .46m.
  for(let j=0;j<24;j++){
    const a=angle+j*2.399963229728653+(Math.sin(x*.123+z*.087+j*13.71)*.13);
    const tier=j%3, rad=.28+.06*tier, h=.68+.085*tier+Math.sin(j*4.4+x*.03)*.04;
    const cx=x+Math.cos(a)*rad, cz=z+Math.sin(a)*rad;
    const dx=Math.cos(a),dz=Math.sin(a),sx=-dz,sz=dx;
    const start=[x+dx*.065,y+.56,z+dz*.065], mid=[cx,y+h,cz], tip=[cx+dx*.085,y+h+.055,cz+dz*.085];
    const w=.058+.014*(j%4);
    const left=[cx+sx*w-dx*.028,y+h-.022,cz+sz*w-dz*.028],right=[cx-sx*w-dx*.028,y+h-.022,cz-sz*w-dz*.028];
    const col=leafColors[j%4];
    b.tri(start,left,mid,col); b.tri(start,mid,right,col);b.tri(mid,left,tip,col);b.tri(mid,tip,right,col);
    // Same leaf underside with subtle darker tint ensures a natural silhouette.
    b.tri(start,mid,left,leafColors[(j+1)%4]);b.tri(start,right,mid,leafColors[(j+1)%4]);
    b.tri(mid,tip,left,leafColors[(j+1)%4]);b.tri(mid,right,tip,leafColors[(j+1)%4]);
  }
  if(hasBlossom)for(let j=0;j<5;j++){
    const a=angle+j*2.3999632297, cx=x+Math.cos(a)*(.16+.025*(j%3)),cz=z+Math.sin(a)*(.16+.025*(j%3)),h=y+.90+.035*(j%2);
    const center=[cx,h,cz],c=petals[j%3];
    for(let k=0;k<5;k++){const u=a+k*PI*2/5,v=u+PI*2/5;b.tri(center,[cx+Math.cos(v)*.065,h-.018,cz+Math.sin(v)*.065],[cx+Math.cos(u)*.065,h-.018,cz+Math.sin(u)*.065],c);}
  }
}
/* V181 High-only street-level detail. A prop that receives detail keeps its
   original box calls (same vertex and index counts, so every recorded range
   stays put), with those boxes reshaped to sit inside the new silhouette. The
   extra faces are queued here and appended after all historical town geometry.
   Nothing extends past the original prop envelope. */
export const TOWN_STREET_DETAIL_LIMITS = Object.freeze({
  // Keep the existing strict <25,000 total town triangle gate in every chunk.
  // Exact V180 town totals: -20 22862, -21 23585, -22 19849.
  maxIncrementalTrianglesTotal: 8551,
  maxIncrementalTrianglesPerChunk: 5000,
  maxChunkTriangles: 24999,
  chunkHeadroom: Object.freeze({ '-20': 2137, '-21': 1414, '-22': 5000 })
});
// Exact appended triangles per prop.
const DETAIL_TRIS = Object.freeze({ crates: 368, cafe: 204, bollard: 184 });

function createStreetDetail(limit) {
  const jobs = [];
  const counts = { bollard: 0, crates: 0, cafe: 0 };
  let reserved = 0;
  return {
    counts,
    get reservedTriangles() { return reserved; },
    // False leaves the caller's original geometry exactly as it was.
    reserve(kind, triangles, emit, b, x, y, z, angle) {
      if (reserved + triangles > limit) return null;
      reserved += triangles;
      counts[kind]++;
      const job = { kind, triangles, emit, x, y, z, angle,
        coreVertexStart: b.p.length / 3, coreIndexStart: b.i.length };
      jobs.push(job);
      return job;
    },
    close(job, b) {
      if (!job) return;
      job.coreVertexCount = b.p.length / 3 - job.coreVertexStart;
      job.coreIndexCount = b.i.length - job.coreIndexStart;
    },
    flush(b) {
      const assemblies = [];
      for (const job of jobs) {
        const { emit, ...record } = job;
        record.vertexStart = b.p.length / 3;
        record.indexStart = b.i.length;
        emit();
        record.vertexCount = b.p.length / 3 - record.vertexStart;
        record.indexCount = b.i.length - record.indexStart;
        assemblies.push(record);
      }
      return assemblies;
    }
  };
}

const localFrame = (x, y, z, angle) => {
  const co = Math.cos(angle), si = Math.sin(angle);
  return (dx, dy, dz) => [x + dx * co + dz * si, y + dy, z - dx * si + dz * co];
};

// Outward-wound faceted surface of revolution. profile: [radius, height] pairs
// running up the outside (and optionally inward across the top).
function addLathe(b, p, sides, profile, col, masonry = false) {
  for (let k = 0; k < sides; k++) {
    const a0 = k / sides * PI * 2, a1 = (k + 1) / sides * PI * 2;
    for (let j = 0; j < profile.length - 1; j++) {
      const [r0, y0] = profile[j], [r1, y1] = profile[j + 1];
      const A = p(Math.cos(a0) * r0, y0, Math.sin(a0) * r0);
      const B = p(Math.cos(a0) * r1, y1, Math.sin(a0) * r1);
      const C = p(Math.cos(a1) * r1, y1, Math.sin(a1) * r1);
      const D = p(Math.cos(a1) * r0, y0, Math.sin(a1) * r0);
      const plane = !masonry ? null : y0 === y1 ? 'xz' : Math.abs(D[0] - A[0]) > Math.abs(D[2] - A[2]) ? 'xy' : 'zy';
      b.face(A, B, C, D, col, plane);
    }
  }
}

function addDisc(b, p, sides, radius, height, col, masonry = false) {
  for (let k = 0; k < sides; k++) {
    const a0 = k / sides * PI * 2, a1 = (k + 1) / sides * PI * 2;
    b.tri(p(0, height, 0), p(Math.cos(a1) * radius, height, Math.sin(a1) * radius),
      p(Math.cos(a0) * radius, height, Math.sin(a0) * radius), col, masonry ? 'xz' : null);
  }
}

// Slatted crate skin on the original box envelope: stiles, rails, a diagonal
// brace on each side and three top planks. None of the faces overlap.
function addCrateTrim(b, p, hx, hz, y0, y1, frameCol, braceCol) {
  const stile = 0.05, rail = 0.065, brace = 0.05;
  for (const [nx, nz, depth, half] of [[1, 0, hx, hz], [0, 1, hz, hx], [-1, 0, hx, hz], [0, -1, hz, hx]]) {
    const at = (u, v, inset = 0) => p(nx * (depth - inset) + nz * u, v, nz * (depth - inset) - nx * u);
    const quad = (u0, u1, v0, v1) => b.face(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1), frameCol);
    const inner = half - stile;
    quad(-half, -inner, y0, y1);
    quad(inner, half, y0, y1);
    quad(-inner, inner, y0, y0 + rail);
    quad(-inner, inner, y1 - rail, y1);
    b.face(at(-inner, y0 + rail, 0.005), at(-inner + brace, y0 + rail, 0.005),
      at(inner, y1 - rail, 0.005), at(inner - brace, y1 - rail, 0.005), braceCol);
  }
  const gap = 0.012, plank = (hz * 2 - gap * 2) / 3;
  for (let k = 0; k < 3; k++) {
    const z0 = -hz + k * (plank + gap), z1 = z0 + plank;
    b.face(p(-hx, y1, z0), p(-hx, y1, z1), p(hx, y1, z1), p(hx, y1, z0), frameCol);
  }
}

// Coastal village wooden crate stack & banded barrel/amphora (zero logos/text).
function addCratesProp(b, x, y, z, angle, box, tint, detail = null) {
  const pine = tint(0x9a7b56);
  const pineDark = tint(0x7c6041);
  const hoop = tint(0x3a3f3d);
  const co = Math.cos(angle), si = Math.sin(angle);
  const p = (dx, dz) => [x + dx * co + dz * si, z - dx * si + dz * co];
  const [cx, cz] = p(-0.18, -0.14);
  const [ux, uz] = p(-0.14, -0.10);
  const [bx, bz] = p(0.32, 0.22);
  const shade = (c, k) => [c[0] * k, c[1] * k, c[2] * k];
  const fine = detail?.reserve('crates', DETAIL_TRIS.crates, () => {
    addCrateTrim(b, localFrame(cx, y, cz, angle), 0.27, 0.27, 0, 0.48, pine, pineDark);
    addCrateTrim(b, localFrame(ux, y, uz, angle + 0.18), 0.21, 0.22, 0.49, 0.87, shade(pine, 0.92), pineDark);
    const barrel = localFrame(bx, y, bz, angle);
    addLathe(b, barrel, 12, [[0.19, 0], [0.222, 0.20], [0.222, 0.48], [0.19, 0.68], [0.165, 0.68], [0.165, 0.665]], pineDark);
    addDisc(b, barrel, 12, 0.165, 0.665, shade(pineDark, 0.88));
    addLathe(b, barrel, 12, [[0.198, 0.09], [0.216, 0.10], [0.216, 0.13], [0.205, 0.14]], hoop);
    addLathe(b, barrel, 12, [[0.212, 0.51], [0.24, 0.52], [0.24, 0.56], [0.203, 0.57]], hoop);
  }, b, x, y, z, angle);
  if (fine) {
    // Recessed cores behind the slats, and hidden inside the barrel staves.
    box(b, cx, y + 0.234, cz, 0.516, 0.468, 0.516, shade(pine, 0.72), angle);
    box(b, ux, y + 0.674, uz, 0.396, 0.368, 0.416, shade(pineDark, 0.78), angle + 0.18);
    box(b, bx, y + 0.33, bz, 0.24, 0.66, 0.24, pineDark, angle);
    box(b, bx, y + 0.54, bz, 0.20, 0.06, 0.20, hoop, angle);
    detail.close(fine, b);
    return;
  }
  box(b, cx, y + 0.24, cz, 0.54, 0.48, 0.54, pine, angle);
  box(b, ux, y + 0.68, uz, 0.42, 0.38, 0.44, pineDark, angle + 0.18);
  box(b, bx, y + 0.34, bz, 0.44, 0.68, 0.44, pineDark, angle);
  box(b, bx, y + 0.54, bz, 0.48, 0.06, 0.48, hoop, angle);
}

// Ground-level cafe bistro table, two chairs & optional striped sun umbrella.
function addCafeSetProp(b, x, y, z, angle, withUmbrella, colA, colB, box, tint, mult, onFurnitureRange = null, detail = null) {
  const furnitureStart = b.i.length;
  const iron = tint(0x363d3b);
  const topCol = tint(0xe6decb);
  const wood = tint(0x7f5b3f);
  const co = Math.cos(angle), si = Math.sin(angle);
  const p = (dx, dz) => [x + dx * co + dz * si, z - dx * si + dz * co];
  // A range that the photoreal pass may hide gets no appended detail: it would
  // stay visible on top of the replacement model.
  const fine = !onFurnitureRange && detail?.reserve('cafe', DETAIL_TRIS.cafe, () => {
    const q = localFrame(x, y, z, angle);
    addLathe(b, q, 12, [[0.375, 0.71], [0.39, 0.722], [0.39, 0.762], [0.378, 0.77]], mult(topCol, 0.92));
    addDisc(b, q, 12, 0.378, 0.77, topCol);
    const part = (dx, cy, dz, w, h, d, col) => {
      const c = q(dx, cy, dz);
      box(b, c[0], c[1], c[2], w, h, d, col, angle);
    };
    for (const sgn of [-1, 1]) {
      // The fourth leg is the reshaped original post.
      for (const [lx, lz] of [[0.185, -0.185], [-0.185, 0.185], [0.185, 0.185]]) {
        part(lx, 0.21, sgn * (0.60 + lz), 0.04, 0.42, 0.04, iron);
      }
      for (const lx of [-0.1925, 0.1925]) part(lx, 0.635, sgn * 0.78, 0.035, 0.31, 0.04, iron);
      part(0, 0.64, sgn * 0.78, 0.35, 0.06, 0.03, wood);
    }
  }, b, x, y, z, angle);
  // Table pedestal + base + round-feeling square tabletop
  box(b, x, y + 0.04, z, 0.46, 0.08, 0.46, iron, angle);
  box(b, x, y + 0.39, z, 0.08, 0.66, 0.08, iron, angle);
  if (fine) box(b, x, y + 0.739, z, 0.50, 0.048, 0.50, topCol, angle);
  else box(b, x, y + 0.74, z, 0.78, 0.06, 0.78, topCol, angle);
  // Two compact chairs positioned opposite each other along the street axis.
  for (const sgn of [-1, 1]) {
    const [cx, cz] = p(0, sgn * 0.60);
    if (fine) {
      const [lx, lz] = p(-0.185, sgn * (0.60 - 0.185));
      box(b, lx, y + 0.21, lz, 0.04, 0.42, 0.04, iron, angle);
    } else box(b, cx, y + 0.22, cz, 0.08, 0.44, 0.08, iron, angle);
    box(b, cx, y + 0.45, cz, 0.42, 0.06, 0.42, wood, angle);
    const [bx, bz] = p(0, sgn * 0.78);
    if (fine) box(b, bx, y + 0.835, bz, 0.42, 0.09, 0.06, mult(wood, 0.88), angle);
    else box(b, bx, y + 0.68, bz, 0.42, 0.40, 0.06, mult(wood, 0.88), angle);
  }
  if (fine) detail.close(fine, b);
  if (onFurnitureRange) onFurnitureRange(furnitureStart, b.i.length - furnitureStart);
  if (withUmbrella) {
    box(b, x, y + 1.56, z, 0.07, 1.62, 0.07, iron, angle);
    const apex = [x, y + 2.50, z];
    const r = 1.18, eave = y + 2.10, segs = 6;
    for (let k = 0; k < segs; k++) {
      const a0 = angle + (k / segs) * PI * 2;
      const a1 = angle + ((k + 1) / segs) * PI * 2;
      const q0 = [x + Math.cos(a0) * r, eave, z + Math.sin(a0) * r];
      const q1 = [x + Math.cos(a1) * r, eave, z + Math.sin(a1) * r];
      const col = k % 2 === 0 ? colA : colB;
      b.tri(apex, q1, q0, col);
      b.face([q0[0], eave - 0.14, q0[2]], [q1[0], eave - 0.14, q1[2]], q1, q0, mult(col, 0.82));
    }
  }
}

// Blank dark slate cafe A-frame menu board (original, zero text or branding).
function addMenuBoardProp(b, x, y, z, angle, box, tint) {
  const frame = tint(0x6d5039);
  const slate = tint(0x283230);
  box(b, x, y + 0.44, z, 0.42, 0.88, 0.56, frame, angle + 0.12);
  box(b, x - 0.21, y + 0.48, z, 0.04, 0.68, 0.46, slate, angle + 0.12);
}

// Low coastal stone/iron pedestrian plaza bollard.
function addBollardProp(b, x, y, z, angle, box, tint, detail = null) {
  const stone = tint(0x9a9284);
  const cap = tint(0x3f4745);
  const fine = detail?.reserve('bollard', DETAIL_TRIS.bollard, () => {
    const p = localFrame(x, y, z, angle);
    addLathe(b, p, 8, [[0.11, 0], [0.11, 0.06], [0.092, 0.09], [0.088, 0.58], [0.102, 0.60], [0.102, 0.63], [0.088, 0.65], [0.088, 0.67]], stone, true);
    addLathe(b, p, 8, [[0.088, 0.67], [0.13, 0.68], [0.13, 0.72], [0.09, 0.745], [0.05, 0.75]], cap);
    addDisc(b, p, 8, 0.05, 0.75, cap);
  }, b, x, y, z, angle);
  if (fine) {
    box(b, x, y + 0.33, z, 0.10, 0.66, 0.10, stone, angle, true);
    box(b, x, y + 0.705, z, 0.10, 0.05, 0.10, cap, angle);
    detail.close(fine, b);
    return;
  }
  box(b, x, y + 0.34, z, 0.22, 0.68, 0.22, stone, angle, true);
  box(b, x, y + 0.71, z, 0.26, 0.08, 0.26, cap, angle);
}

function addBranchFurniture(tile, furniture, {box,tint,mult}, townPropHook = null, detail = null) {
  const b=tile.prop, metal=tint(0x3d4743), wood=tint(0x80654b);
  const stone=tint(0xada792), terracotta=tint(0x947053), lens=tint(0xe7d6ad);
  for (const f of furniture) {
    const {x,y,z,angle,nx,nz,side}=f;
    if(f.kind==='lamp') {
      box(b,x,y+.06,z,.38,.26,.38,stone,angle,true);
      box(b,x,y+.29,z,.19,.28,.19,metal,angle);
      box(b,x,y+1.89,z,.095,3.38,.095,metal,angle);
      box(b,x-side*nx*.30,y+3.52,z-side*nz*.30,.68,.085,.10,metal,angle);
      box(b,x-side*nx*.58,y+3.43,z-side*nz*.58,.26,.18,.22,lens,angle,5);
      box(b,x-side*nx*.58,y+3.55,z-side*nz*.58,.33,.065,.27,metal,angle);
    } else if(f.kind==='bench') {
      // Small plain wooden seat, cast-metal frame and slatted back.
      for(const t of [-.66,.66]) {
        const dx=Math.sin(angle)*t,dz=Math.cos(angle)*t;
        box(b,x+dx,y+.24,z+dz,.43,.48,.085,metal,angle);
        box(b,x+dx+side*nx*.21,y+.61,z+dz+side*nz*.21,.075,.73,.085,metal,angle);
      }
      for(let k=0;k<3;k++)box(b,x+nx*(k-1)*.14,y+.49,z+nz*(k-1)*.14,.13,.065,1.62,wood,angle);
      for(let k=0;k<3;k++)box(b,x+side*nx*.22,y+.65+k*.12,z+side*nz*.22,.07,.10,1.62,mult(wood,.86),angle);
    } else if(f.kind==='planter') {
      if (townPropHook?.wantBranchPlanter()) {
        const start = b.i.length;
        addPlanterProp(b,x,y,z,angle,box,tint,true);
        townPropHook.record('plant', 'branch', start, b.i.length - start, x, y, z, angle);
      } else {
        addPlanterProp(b,x,y,z,angle,box,tint,true);
      }
    } else if(f.kind==='crates') {
      addCratesProp(b,x,y,z,angle,box,tint,detail);
    } else {
      // Existing foliage atlas, no new draw/material; low stone planting bed.
      box(b,x,y+.06,z,1.46,.25,1.46,stone,angle,true);
      box(b,x,y+.20,z,1.28,.16,1.28,terracotta,angle);
      tile.plants.push([5,x,y+.27,z,2.03,2.34,angle,0.93]);
    }
  }
}

// Deterministic planner for cohesive storefront life along the 576m C1 sidewalk
// and safe recessed plaza pockets. Strictly outside C1 asphalt, branch corridor,
// building AABBs, legacy reserves, lamps, and street-tree pits.
export function planTownStreetLife(id, plan, branchFurniture = [], { roadX, roadSlope, surface, h2 }) {
  if (!isTownChunk(id)) return [];
  const z0 = id * L;
  const items = [];
  const { buildings, lamps, streetTrees, sidewalk } = plan;

  const actualWalkHeight=(x,z)=>{const y=surface(x,z),o=x-roadX(z);for(let i=1;i<sidewalk.length;i++){const a=sidewalk[i-1],b=sidewalk[i];if(z<a.z||z>b.z||b.z-a.z>3.5)continue;const t=(z-a.z)/(b.z-a.z);if(o>=mix(a.lo,b.lo,t)&&o<=mix(a.hi,b.hi,t))return y+.12;}return y;};
  const clearOfObstacles = (x, z, o, radius) => {
    if (o - radius < TOWN_STREET_LIFE_LIMITS.minClearFromC1Asphalt) return false;
    if (o + radius > sidewalkOuter(z) + 1.6) return false;
    if (overlapsLegacyReserve(id, o - radius - 0.15, o + radius + 0.15, z - radius - 0.15, z + radius + 0.15)) return false;
    if (id === TOWN_BRANCH_CHUNK_ID && isInTownBranchReservedEnvelope(o, z, radius + 0.3)) return false;
    const bPad = TOWN_STREET_LIFE_LIMITS.minBuildingPad;
    if (buildings.some(b => o + radius > b.minOff - bPad && o - radius < b.maxOff + bPad &&
        z + radius > b.minZ - bPad && z - radius < b.maxZ + bPad)) return false;
    if (lamps.some(l => Math.hypot(x - l.x, z - l.z) < radius + 0.55)) return false;
    if (streetTrees.some(t => Math.hypot(x - t.x, z - t.z) < radius + 1.15)) return false;
    if (branchFurniture.some(f => Math.hypot(x - f.x, z - f.z) < radius + f.radius + 0.45)) return false;
    if (items.some(it => Math.hypot(x - it.x, z - it.z) < radius + it.radius + 0.42)) return false;
    return true;
  };

  const tryAdd = (kind, z, o, radius, extra = {}) => {
    if (items.length >= TOWN_STREET_LIFE_LIMITS.maxPropsPerChunk) return false;
    if (townWeight(z) < 0.25) return false;
    if (o + radius > sidewalkOuter(z) + 0.35) return false;
    const x = roadX(z) + o;
    if (!clearOfObstacles(x, z, o, radius)) return false;
    // Check the actual world-space radius against C1 and the branch reserve.
    const corners=[];for(let k=0;k<16;k++){const a=k/16*2*PI,xx=x+radius*Math.cos(a),zz=z+radius*Math.sin(a),oo=xx-roadX(zz);if(oo<TOWN_STREET_LIFE_LIMITS.minClearFromC1Asphalt||id===TOWN_BRANCH_CHUNK_ID&&isInTownBranchReservedEnvelope(oo,zz,.2))return false;corners.push([xx,zz,oo]);}
    if(buildings.some(b=>corners.some(([xx,zz,oo])=>oo>b.minOff-.28&&oo<b.maxOff+.28&&zz>b.minZ-.28&&zz<b.maxZ+.28)))return false;
    const y = surface(x, z);
    if (!Number.isFinite(y)) return false;
    const sx = Math.abs(surface(x + 0.45, z) - surface(x - 0.45, z));
    const sz = Math.abs(surface(x, z + 0.45) - surface(x, z - 0.45));
    if (sx > TOWN_STREET_LIFE_LIMITS.maxSlopeDelta || sz > TOWN_STREET_LIFE_LIMITS.maxSlopeDelta) return false;
    // Find actual walkable stone strips, not merely the planned sidewalk width.
    // Cafe seating uses one small grounded level stone pad under table/chairs.
    const angle=Math.atan(roadSlope(z)),co=Math.cos(angle),si=Math.sin(angle);
    const hw=kind==='cafe-set'?.48:radius*.60,hd=kind==='cafe-set'?.91:radius*.60;
    const support=[];
    for(const u of [-hw,0,hw])for(const v of [-hd,0,hd])support.push(actualWalkHeight(x+u*co+v*si,z-u*si+v*co));
    const foundationMin=Math.min(...support),foundationMax=Math.max(...support);
    if(!Number.isFinite(foundationMax)||foundationMax-foundationMin>(kind==='cafe-set'?.28:.35))return false;
    const ySeat=kind==='cafe-set'?foundationMax+.025:foundationMin;
    items.push({
      kind, x, y: ySeat, z, o, radius,
      angle: Math.atan(roadSlope(z)),
      terrainY: y, foundationMin, foundationMax,
      slopeX: sx,
      slopeZ: sz,
      ...extra
    });
    return true;
  };

  // 1. Safe plaza cafe clusters (table + 2 chairs + striped umbrella on hero pockets).
  const cafeCenters = {
    [-20]: [
      { dz: 85, o: 12.85, umb: true },
      { dz: 91, o: 12.75, umb: false },
      { dz: 99, o: 12.85, umb: true },
      { dz: 106, o: 12.75, umb: false }
    ],
    [-21]: [
      { dz: 176, o: 12.65, umb: true },
      { dz: 170, o: 12.60, umb: false },
      { dz: 90,  o: 12.95, umb: true },
      { dz: 82,  o: 12.85, umb: false },
      { dz: 56,  o: 12.70, umb: true },
      { dz: 49,  o: 12.65, umb: false },
      { dz: 20,  o: 12.65, umb: true }
    ],
    [-22]: [
      { dz: 175, o: 12.55, umb: true },
      { dz: 169, o: 12.55, umb: false },
      { dz: 122, o: 12.85, umb: true },
      { dz: 115, o: 12.80, umb: false },
      { dz: 83,  o: 12.60, umb: true },
      { dz: 76,  o: 12.55, umb: false }
    ]
  };
  (cafeCenters[id] || []).forEach((c, i) => {
    const z = z0 + c.dz;
    const colIdx = Math.floor(h2(id, i, 6101) * AWNING_PALETTE.length);
    const ok = tryAdd('cafe-set', z, c.o, c.umb ? 1.22 : 1.06, {
      withUmbrella: !!c.umb,
      colA: AWNING_PALETTE[colIdx],
      colB: AWNING_STRIPE_ALT[colIdx]
    });
    if (ok && c.umb) {
      // Pair hero cafe clusters with a small blank A-frame menu board.
      tryAdd('menu', z + 1.85, Math.max(11.3, c.o - 0.85), 0.36);
    }
  });

  // Fill a genuinely usable paved pocket only if the planned cafe sites were
  // rejected for the local branch, existing vegetation or steep terrain. Do
  // not widen the street, move buildings or relax any spatial exclusion.
  if(items.filter(it=>it.kind==='cafe-set').length<2){
    for(let dz=18;dz<=174&&items.filter(it=>it.kind==='cafe-set').length<2;dz+=2){
      for(const o of [11.5,12.0,12.5,13.0,13.5]){
        const z=z0+dz, colIdx=Math.floor(h2(id,dz,6101)*AWNING_PALETTE.length);
        if(tryAdd('cafe-set',z,o,1.06,{withUmbrella:false,colA:AWNING_PALETTE[colIdx],colB:AWNING_STRIPE_ALT[colIdx]}))break;
      }
    }
  }

  // 2. Planter cadence along the entire 576m route so no huge empty gaps appear.
  const startDz = id === -22 ? 46 : 14;
  const endDz = id === -20 ? 158 : 182;
  for (let dz = startDz; dz <= endDz; dz += 11) {
    const z = z0 + dz;
    const o = dz % 22 === 0 ? 12.35 : 13.05;
    const placed = tryAdd('planter', z, o, 0.54, { hasBlossom: h2(id, dz, 6201) > 0.42 });
    if (!placed) {
      // Fallback slightly closer to curb edge if building/tree occupies primary lane.
      tryAdd('planter', z, 11.20, 0.54, { hasBlossom: h2(id, dz, 6202) > 0.45 });
    }
  }

  // 3. Coastal fishing-village crates & barrel accents near storefronts.
  for (let dz = startDz + 6; dz <= endDz - 4; dz += 26) {
    const z = z0 + dz;
    if (!tryAdd('crates', z, 13.25, 0.74)) {
      tryAdd('crates', z, 12.55, 0.74);
    }
  }

  // 4. Public promenade benches & subtle curb bollards framing plazas.
  const benchOffsets = id === -21 ? [36, 70, 152] : id === -22 ? [62, 100, 140] : [18, 94];
  for (const dz of benchOffsets) {
    tryAdd('bench', z0 + dz, 10.95, 0.86);
  }
  const bollardOffsets = id === -21 ? [76, 96, 162] : id === -22 ? [108, 132] : [78, 112];
  for (const dz of bollardOffsets) {
    tryAdd('bollard', z0 + dz, 9.45, 0.24);
  }

  return items;
}

function addTownStreetLife(b, items, { box, tint, mult }, townPropHook = null, detail = null) {
  const metal = tint(0x3a4240);
  const wood = tint(0x826347);
  for (const it of items) {
    const { x, y, z, angle } = it;
    if (it.kind === 'cafe-set') {
      const bottom=it.foundationMin-.08;box(b,x,(bottom+y)/2,z,.96,y-bottom,1.82,tint(0xb0a48e),angle,true);
      const onRange = townPropHook?.wantLifeCafe()
        ? (start, count) => townPropHook.record('cafe', 'life', start, count, x, y, z, angle)
        : null;
      addCafeSetProp(b, x, y, z, angle, it.withUmbrella, tint(it.colA), tint(it.colB), box, tint, mult, onRange, detail);
    } else if (it.kind === 'planter') {
      if (townPropHook?.wantLifePlanter()) {
        const start = b.i.length;
        addPlanterProp(b, x, y, z, angle, box, tint, it.hasBlossom);
        townPropHook.record('plant', 'life', start, b.i.length - start, x, y, z, angle);
      } else {
        addPlanterProp(b, x, y, z, angle, box, tint, it.hasBlossom);
      }
    } else if (it.kind === 'crates') {
      addCratesProp(b, x, y, z, angle, box, tint, detail);
    } else if (it.kind === 'menu') {
      addMenuBoardProp(b, x, y, z, angle, box, tint);
    } else if (it.kind === 'bollard') {
      addBollardProp(b, x, y, z, angle, box, tint, detail);
    } else if (it.kind === 'bench') {
      const co = Math.cos(angle), si = Math.sin(angle);
      for (const dz of [-0.60, 0.60]) {
        box(b, x + dz * si, y + 0.23, z + dz * co, 0.42, 0.46, 0.09, metal, angle);
      }
      box(b, x, y + 0.48, z, 0.44, 0.07, 1.56, wood, angle);
      box(b, x + 0.20 * co, y + 0.72, z - 0.20 * si, 0.07, 0.30, 1.56, mult(wood, 0.88), angle);
    }
  }
}
// Stepped grocer courtyard in the vacant lot behind the chunk -20 sidewalk.
// Visual only: no walkway link, collision or navigation claim.
export const TOWN_COURTYARD = Object.freeze({
  oMin: 14.8, oMax: 16.9, zMin: -3766.6, zMax: -3759.4,
  oSplit: 15.85, zSplit: -3763,
  lift: 0.07, burial: 0.12, minStep: 0.16,
  // Terraces are only built where the lot is actually graded.
  minGrade: 0.5, maxGrade: 1.6
});

// Returns null unless the whole envelope is free and supported by graded ground.
export function planTownCourtyard(id, { plan, occupants = [], people = [], doorsteps = [], plants = [], rocks = [] }, { roadX, surface }) {
  if (id !== TOWN_BRANCH_CHUNK_ID) return null;
  const C = TOWN_COURTYARD;
  const { oMin, oMax, zMin, zMax } = C;
  if (doesBoxOverlapBranchEnvelope(oMin, oMax, zMin, zMax, 0.35)) return null;
  if (plan.sidewalk.some(s => s.z >= zMin - 3 && s.z <= zMax + 3 && s.hi + 0.15 > oMin)) return null;
  if (plan.buildings.some(b => oMax > b.minOff - 0.3 && oMin < b.maxOff + 0.3 &&
      zMax > b.minZ - 0.3 && zMin < b.maxZ + 0.3)) return null;
  // Distance from a world point to the envelope in road-relative space.
  const gap = (x, z) => {
    const o = x - roadX(z);
    return Math.hypot(Math.max(oMin - o, 0, o - oMax), Math.max(zMin - z, 0, z - zMax));
  };
  if ([...occupants, ...people].some(it => gap(it.x, it.z) < it.radius + 0.1)) return null;
  if ([...plan.lamps, ...plan.streetTrees].some(it => gap(it.x, it.z) < 0.8)) return null;
  if (plants.some(p => gap(p[1], p[3]) < 0.3)) return null;
  if (rocks.some(r => gap(r[0], r[2]) < Math.max(r[3], r[5]))) return null;
  for (const d of doorsteps) {
    for (const [a, c] of [[d.doorPoint, d.stepPoint], [d.stepPoint, d.targetPoint]]) {
      const n = Math.max(1, Math.ceil(Math.hypot(c[0] - a[0], c[1] - a[1]) / 0.25));
      for (let i = 0; i <= n; i++) {
        if (gap(mix(a[0], c[0], i / n), mix(a[1], c[1], i / n)) < d.width * 0.5 + 0.2) return null;
      }
    }
    if (d.planterPos && gap(d.planterPos[0], d.planterPos[2]) < 0.6) return null;
  }

  const ground = (o0, o1, z0, z1) => {
    const nx = Math.ceil((o1 - o0) / 0.2), nz = Math.ceil((z1 - z0) / 0.2);
    let min = Infinity, max = -Infinity;
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const z = mix(z0, z1, j / nz), y = surface(roadX(z) + mix(o0, o1, i / nx), z);
      if (!Number.isFinite(y)) return null;
      min = Math.min(min, y);
      max = Math.max(max, y);
    }
    return { min, max };
  };
  const whole = ground(oMin, oMax, zMin, zMax);
  if (!whole) return null;
  const grade = whole.max - whole.min;
  if (grade < C.minGrade || grade > C.maxGrade) return null;

  // Split across whichever axis carries the larger rise, so each slab hugs it.
  const candidates = [
    [[oMin, C.oSplit, zMin, zMax], [C.oSplit, oMax, zMin, zMax]],
    [[oMin, oMax, zMin, C.zSplit], [oMin, oMax, C.zSplit, zMax]]
  ].map((rects, k) => ({
    split: k === 0 ? 'o' : 'z',
    levels: rects.map(([o0, o1, z0, z1]) => {
      const g = ground(o0, o1, z0, z1);
      return { o0, o1, z0, z1, top: g.max + C.lift, bottom: g.min - C.burial };
    })
  }));
  const rise = c => Math.abs(c.levels[0].top - c.levels[1].top);
  const chosen = rise(candidates[0]) >= rise(candidates[1]) ? candidates[0] : candidates[1];
  const [a, b] = chosen.levels;
  if (rise(chosen) < C.minStep) {
    const upper = a.top >= b.top ? a : b;
    upper.top = Math.min(a.top, b.top) + C.minStep;
  }
  return { oMin, oMax, zMin, zMax, split: chosen.split, grade, levels: chosen.levels };
}

function addTownCourtyard(b, yard, mobile, { roadX, roadSlope, box, tint, mult }) {
  const pave = tint(0xc1b59f), wall = tint(0x988c78), coping = tint(0xd8cdb6);
  const timber = tint(0x80603f), pine = tint(0xa4825b), iron = tint(0x3a423f);
  const soil = tint(0x4b3a2e), terra = tint(0xab6648);
  const leaves = [tint(0x3f653d), tint(0x668a49)];
  const produce = [tint(0xd98a2b), tint(0xb4432f), tint(0x8a9c3c)];
  const stripes = [tint(0x2f6356), tint(0xece9df)];
  const p = (o, y, z) => [roadX(z) + o, y, z];
  const stone = plane => mobile ? null : plane;

  // 1. Two level slabs with retaining skirts buried below the lowest sample.
  const segs = mobile ? 2 : 4;
  for (const { o0, o1, z0, z1, top, bottom } of yard.levels) {
    for (let i = 0; i < segs; i++) {
      const u = mix(z0, z1, i / segs), v = mix(z0, z1, (i + 1) / segs);
      b.face(p(o0, top, u), p(o0, top, v), p(o1, top, v), p(o1, top, u), mult(pave, i % 2 ? 0.95 : 1), stone('xz'));
      b.face(p(o0, bottom, u), p(o0, bottom, v), p(o0, top, v), p(o0, top, u), wall, stone('zy'));
      b.face(p(o1, bottom, v), p(o1, bottom, u), p(o1, top, u), p(o1, top, v), wall, stone('zy'));
    }
    b.face(p(o1, bottom, z0), p(o0, bottom, z0), p(o0, top, z0), p(o1, top, z0), mult(wall, 0.92), stone('xy'));
    b.face(p(o0, bottom, z1), p(o1, bottom, z1), p(o1, top, z1), p(o0, top, z1), mult(wall, 0.92), stone('xy'));
  }

  // Every object sits wholly inside one quadrant, so it rests on one level.
  const floor = (o, z) => yard.levels.find(l => o >= l.o0 && o <= l.o1 && z >= l.z0 && z <= l.z1).top;
  const block = (o, y, z, w, h, d, col, masonry = false) =>
    box(b, roadX(z) + o, y + h * 0.5, z, w, h, d, col, Math.atan(roadSlope(z)), mobile ? false : masonry);
  const items = [];
  const stand = (name, o, z, w, d) => {
    const base = floor(o, z);
    items.push({ name, o0: o - w / 2, o1: o + w / 2, z0: z - d / 2, z1: z + d / 2, base });
    return base;
  };

  // Coping along the step edge, resting on the upper level.
  if (!mobile) {
    const [a, c] = yard.levels;
    const up = a.top >= c.top ? a : c;
    const dir = up === a ? -1 : 1;
    if (yard.split === 'o') {
      const o = TOWN_COURTYARD.oSplit + dir * 0.045;
      block(o, up.top, -3761.2, 0.08, 0.07, 3.4, coping, true);
    } else {
      const z = TOWN_COURTYARD.zSplit + dir * 0.045;
      block(15.35, up.top, z, 0.9, 0.07, 0.08, coping, true);
    }
  }

  // 2. Striped market awning on four posts.
  const eave = Math.max(yard.levels[0].top, yard.levels[1].top) + 2.1;
  const roofY = o => eave + 0.35 * (o - 14.88) / 1.94;
  for (const o of [15.0, 16.7]) for (const z of [-3766.35, -3763.35]) {
    const base = stand('post', o, z, 0.09, 0.09);
    block(o, base, z, 0.09, roofY(o) - base, 0.09, iron);
  }
  for (let k = 0; k < 5; k++) {
    const u = mix(-3766.5, -3763.2, k / 5), v = mix(-3766.5, -3763.2, (k + 1) / 5);
    const col = stripes[k % 2];
    b.face(p(14.88, roofY(14.88), u), p(14.88, roofY(14.88), v), p(16.82, roofY(16.82), v), p(16.82, roofY(16.82), u), col);
    if (!mobile) b.face(p(14.88, eave - 0.16, u), p(14.88, eave - 0.16, v), p(14.88, eave, v), p(14.88, eave, u), mult(col, 0.84));
  }

  // 3. Grocer counter with produce.
  const counter = stand('counter', 16.25, -3764.8, 0.68, 2.08);
  block(16.25, counter, -3764.8, 0.60, 0.81, 2.0, timber);
  block(16.25, counter + 0.81, -3764.8, 0.68, 0.06, 2.08, pine);
  const fruit = mobile ? 3 : 12;
  for (let k = 0; k < fruit; k++) {
    const o = mobile ? 16.22 : 16.11 + 0.26 * (k % 2);
    const z = mobile ? -3765.4 + 0.6 * k : -3765.65 + 0.34 * Math.floor(k / 2);
    const size = mobile ? 0.34 : 0.2;
    block(o, counter + 0.87, z, size, 0.13, size, produce[mobile ? k : Math.floor(k / 4)]);
  }

  // 4. Delivery crates beside the stall.
  for (const [z, h] of [[-3765.6, 0.46], [-3764.9, 0.34]]) {
    const base = stand('crate', 15.38, z, 0.56, 0.56);
    block(15.38, base, z, 0.52, h, 0.52, pine);
    if (!mobile) for (const t of [0.08, h - 0.1]) block(15.38, base + t, z, 0.55, 0.045, 0.55, timber);
  }

  // Folded-leaf tuft, rooted at soil height.
  const tuft = (o, y, z, size, count) => {
    for (let k = 0; k < count; k++) {
      const a = k / count * PI * 2 + z;
      const dx = Math.cos(a) * size, dz = Math.sin(a) * size;
      b.tri(p(o, y, z), p(o + dx - dz * 0.35, y + size * 1.1, z + dz + dx * 0.35),
        p(o + dx * 1.25, y + size * 1.55, z + dz * 1.25), leaves[k % 2]);
      b.tri(p(o, y, z), p(o + dx * 1.25, y + size * 1.55, z + dz * 1.25),
        p(o + dx + dz * 0.35, y + size * 1.1, z + dz - dx * 0.35), leaves[(k + 1) % 2]);
    }
  };

  // 5. Masonry planter along the inland edge.
  const bed = stand('planter', 16.38, -3761.25, 0.76, 2.5);
  if (mobile) {
    block(16.38, bed, -3761.25, 0.72, 0.45, 2.46, wall);
    block(16.38, bed + 0.45, -3761.25, 0.56, 0.04, 2.3, soil);
    for (const z of [-3761.9, -3760.7]) tuft(16.38, bed + 0.49, z, 0.22, 2);
  } else {
    for (const side of [-1, 1]) {
      block(16.38 + side * 0.30, bed, -3761.25, 0.12, 0.45, 2.46, wall, true);
      block(16.38, bed, -3761.25 + side * 1.17, 0.48, 0.45, 0.12, wall, true);
      block(16.38 + side * 0.30, bed + 0.45, -3761.25, 0.16, 0.06, 2.5, coping, true);
      block(16.38, bed + 0.45, -3761.25 + side * 1.17, 0.44, 0.06, 0.16, coping, true);
    }
    block(16.38, bed, -3761.25, 0.48, 0.38, 2.22, soil);
    for (let k = 0; k < 6; k++) tuft(16.38, bed + 0.38, -3762.1 + k * 0.34, 0.19, 4);
  }

  // 6. Two terracotta pots on the road side.
  for (const [z, r] of [[-3761.5, 0.22], [-3760.2, 0.27]]) {
    const base = stand('pot', 15.32, z, r * 2 + 0.06, r * 2 + 0.06);
    block(15.32, base, z, r * 1.7, r * 1.6, r * 1.7, terra);
    if (!mobile) {
      block(15.32, base + r * 1.6, z, r * 2, 0.07, r * 2, mult(terra, 1.12));
      tuft(15.32, base + r * 1.6 + 0.07, z, r * 0.8, 4);
    } else if (r > 0.25) tuft(15.32, base + r * 1.6, z, r * 0.8, 2);
  }
  return items;
}

export function buildCoastalTown(tile, id, mobile, { roadX, roadSlope, surface, h2, box, tint, mult }) {
  if (!isTownChunk(id)) return null;
  const b = tile.prop;
  const firstV = b.p.length / 3;
  const firstI = b.i.length;
  const plan = planTownChunk(id, { surface, roadX, roadSlope, h2 });
  const branchFurniture = mobile ? [] : planBranchFurniture(id, plan.buildings, { roadX, surface });
  const streetLife = mobile ? [] : planTownStreetLife(id, plan, branchFurniture, { roadX, roadSlope, surface, h2 });

  const peopleWalkRange = {start:b.i.length,end:0};
  addSidewalk(b, plan.sidewalk, mobile, { roadX, surface, tint, mult });
  peopleWalkRange.end=b.i.length;

  const facadeDepth = mobile ? null : {
    shopDisplays: { cafe: 0, grocer: 0, workshop: 0, total: 0 },
    doorsEnriched: 0,
    awningBrackets: 0,
    balconyCorbels: 0,
    louveredWindows: 0,
    sideWindows: 0,
    gableVents: 0,
    plinthVents: 0,
    quoinedCorners: 0,
    drainpipes: 0,
    eaveDetails: 0,
    litPanes: 0
  };
  const shopSignage=[];
  for (const s of plan.buildings) {
    if (mobile) addLowBuilding(b, s, { box, tint, mult });
    else addHighBuilding(b, s, { box, tint, mult, h2 }, facadeDepth,tile.sign,shopSignage);
  }

  const detail = mobile ? null : createStreetDetail(TOWN_STREET_DETAIL_LIMITS.chunkHeadroom[id]);

  // Minor urban street lamps & stone tree-pit curbs (High only to stay ultra-light on Low).
  if (!mobile) {
    const poleCol = tint(0x3f4644);
    const lanternGlass = tint(0xe8d9b5);
    const curbStone = tint(0xa39b8d);
    for (const lp of plan.lamps) {
      const lampStartVertex=b.p.length/3;
      const lampSite=planScanLamp(b,peopleWalkRange,lp,id,{roadX,roadSlope,streetTrees:plan.streetTrees,streetLife,branchFurniture});
      const foot = lp.y - 0.10;
      const top = lp.y + 3.85;
      box(b, lp.x, (foot + top) * 0.5, lp.z, 0.11, top - foot, 0.11, poleCol, lp.angle);
      box(b, lp.x - 0.24, top - 0.08, lp.z, 0.52, 0.10, 0.12, poleCol, lp.angle);
      box(b, lp.x - 0.42, top - 0.20, lp.z, 0.24, 0.16, 0.22, lanternGlass, lp.angle, 5);
      if(lampSite){(tile.townScanLampSites??=[]).push({...lampSite,vertexStart:lampStartVertex,vertexCount:b.p.length/3-lampStartVertex});}
    }
    for (const tr of plan.streetTrees) {
      // Low stone curb rim framing each sidewalk street-tree pit.
      box(b, tr.x, tr.y + 0.06, tr.z, 1.48, 0.24, 1.48, curbStone, 0, true);
    }
  }

  // Reuse existing instanced foliage pool for street trees (zero extra draw calls).
  const streetTreeCount = mobile ? 0 : plan.streetTrees.length;
  if (!mobile) {
    for (const tr of plan.streetTrees) {
      tile.plants.push([tr.slot, tr.x, tr.y - 0.02, tr.z, tr.w, tr.h, tr.rot, 0.90]);
    }
  }

  const townPropRanges = [];
  const townPropPlacements = [];
  let branchPlanterCount = 0;
  let lifePlanterCount = 0;
  let cafePropCount = 0;
  const townPropHook = mobile ? null : {
    wantBranchPlanter: () => id === TOWN_BRANCH_CHUNK_ID && branchPlanterCount < 1,
    wantLifePlanter: () => (branchPlanterCount + lifePlanterCount) < 2,
    wantLifeCafe: () => cafePropCount < 2,
    record: (kind, source, start, count, x, y, z, angle) => {
      if (count <= 0 || start < 0 || start % 3 !== 0 || count % 3 !== 0) return;
      if (kind === 'plant') {
        const idx = branchPlanterCount + lifePlanterCount;
        const scale = 0.70 + 0.04 * h2(id, idx, 7101);
        if (source === 'branch') branchPlanterCount++;
        else lifePlanterCount++;
        townPropRanges.push({ start, count });
        townPropPlacements.push({ kind: 'plant', source, x, y, z, angle, scale });
      } else if (kind === 'cafe') {
        const scale = 0.90 + 0.05 * h2(id, cafePropCount, 7201);
        cafePropCount++;
        townPropRanges.push({ start, count });
        townPropPlacements.push({ kind: 'cafe', source, x, y, z, angle, scale });
      }
    }
  };
  if (!mobile) addBranchFurniture(tile, branchFurniture, { box, tint, mult }, townPropHook, detail);
  if (!mobile) addTownStreetLife(b, streetLife, { box, tint, mult }, townPropHook, detail);
  if (!mobile && townPropPlacements.length) {
    tile.townPropCandidate = { id, ranges: townPropRanges, placements: townPropPlacements };
  }
  const doorstepAccess = mobile ? [] : planTownDoorstepAccess(id, plan, branchFurniture, streetLife, { roadX, roadSlope, surface, h2 });
  if (!mobile) addDoorstepAccess(b, doorstepAccess, { box, tint, mult });
  const people = mobile ? [] : planTownPeople(id, plan, streetLife, branchFurniture, doorstepAccess, tile, peopleWalkRange, {roadX, roadSlope, overlapsLegacyReserve, townWeight});
  // Appended last so existing index ranges and people placement are unchanged.
  const courtyard = planTownCourtyard(id, {
    plan, occupants: [...branchFurniture, ...streetLife], people, doorsteps: doorstepAccess,
    plants: tile.plants, rocks: tile.rocks
  }, { roadX, surface });
  if (courtyard) {
    const vertexStart = b.p.length / 3, indexStart = b.i.length;
    courtyard.items = addTownCourtyard(b, courtyard, mobile, { roadX, roadSlope, box, tint, mult });
    courtyard.vertexStart = vertexStart;
    courtyard.vertexCount = b.p.length / 3 - vertexStart;
    courtyard.triangles = (b.i.length - indexStart) / 3;
  }
  // High only, after all historical town ranges and placement planning.
  const balconyLife=mobile?[]:appendTownBalconyLife(b,plan.buildings,{tint,mult});
  // Street detail is the final tail, outside every range recorded above.
  let streetDetail = null;
  if (detail) {
    const vertexStart = b.p.length / 3, indexStart = b.i.length;
    const assemblies = detail.flush(b);
    streetDetail = {
      vertexStart, vertexCount: b.p.length / 3 - vertexStart,
      indexStart, indexCount: b.i.length - indexStart,
      triangles: (b.i.length - indexStart) / 3,
      reservedTriangles: detail.reservedTriangles,
      counts: { ...detail.counts }, assemblies
    };
  }
  const streetLifeCounts = {};
  for (const it of streetLife) streetLifeCounts[it.kind] = (streetLifeCounts[it.kind] || 0) + 1;
  const doorstepAccessCounts = {};
  for (const lk of doorstepAccess) doorstepAccessCounts[lk.targetType] = (doorstepAccessCounts[lk.targetType] || 0) + 1;
  const vertexCount = b.p.length / 3 - firstV;
  const triangles = (b.i.length - firstI) / 3;
  return {
    id,
    mobile,
    name: TOWN_INFO.name,
    navigableSideStreets: false,
    buildingCount: plan.buildings.length,
    lampCount: mobile ? 0 : plan.lamps.length,
    streetTreeCount,
    branchFurniture,
    streetLife,
    streetLifeCounts,
    people,
    courtyard,
    photorealPropCount: townPropPlacements.length,
    photorealPlacements: townPropPlacements,
    doorstepAccess,
    doorstepAccessCount: doorstepAccess.length,
    doorstepAccessCounts,
    facadeDepth,
    balconyLife,
    ...(streetDetail ? { streetDetail } : {}),
    shopSignage,
    sidewalkSegments: Math.max(0, plan.sidewalk.length - 1),
    buildings: plan.buildings.map(s => ({
      z: s.z, o: s.o, w: s.w, d: s.d, h: s.h,
      floors: s.floors, roofType: s.roofType, row: s.row,
      yBase: s.yBase, yFloor: s.yFloor, minY: s.minY, maxY: s.maxY,
      minOff: s.minOff, maxOff: s.maxOff, minZ:s.minZ, maxZ:s.maxZ, minBurial: s.minBurial
    })),
    vertexCount,
    triangles
  };
}

// Compute the exact doorway anchor matching addHighBuilding() so every
// walkway/stair run originates directly at a rendered door step.
function getBuildingDoorAnchor(s, side) {
  if (side === 'rear') {
    if (s.id !== TOWN_BRANCH_CHUNK_ID || s.row !== 0) return null;
    const faceX = s.w * 0.5;
    return {
      side: 'rear',
      dir: 1,
      faceX,
      doorZ: 0,
      doorWidth: 0.94,
      stepTopY: s.yFloor + 0.18,
      stepDepth: 0.44
    };
  }
  const faceX = -s.w * 0.5;
  if (s.shop) {
    const bayCount = s.d > 12.8 ? 3 : 2;
    const span = s.d - 1.5;
    const bayW = Math.min(3.1, span / bayCount - 0.72);
    const bz = -span * 0.5 + span * 0.5 / bayCount;
    const doorWidth = Math.min(1.06, bayW * 0.44);
    const doorZ = bz - bayW * 0.5 + doorWidth * 0.5 + 0.04;
    return {
      side: 'front',
      dir: -1,
      faceX,
      doorZ,
      doorWidth,
      stepTopY: s.yFloor + 0.18,
      stepDepth: 0.50
    };
  }
  return {
    side: 'front',
    dir: -1,
    faceX,
    doorZ: -s.d * 0.16,
    doorWidth: 1.06,
    stepTopY: s.yFloor + 0.21,
    stepDepth: 0.54
  };
}

// Interpolate actual rendered C1 sidewalk outer edge (hi) at world z.
function sampleSidewalkOuterAtZ(sidewalk, z) {
  for (let i = 1; i < sidewalk.length; i++) {
    const a = sidewalk[i - 1], c = sidewalk[i];
    if (z < a.z || z > c.z || c.z - a.z > 3.5) continue;
    const t = (z - a.z) / Math.max(1e-6, c.z - a.z);
    return { lo: mix(a.lo, c.lo, t), hi: mix(a.hi, c.hi, t) };
  }
  return null;
}

// Exact oriented quadrilateral prism with outward normals in the prop batch.
function addSlopedRailBeam(b, p0, p1, halfW, halfH, col) {
  const dx = p1[0] - p0[0], dz = p1[2] - p0[2];
  const len = Math.hypot(dx, dz);
  if (len < 1e-4) return;
  const px = (-dz / len) * halfW;
  const pz = (dx / len) * halfW;
  const aLT = [p0[0] - px, p0[1] + halfH, p0[2] - pz];
  const aRT = [p0[0] + px, p0[1] + halfH, p0[2] + pz];
  const aLB = [p0[0] - px, p0[1] - halfH, p0[2] - pz];
  const aRB = [p0[0] + px, p0[1] - halfH, p0[2] + pz];
  const bLT = [p1[0] - px, p1[1] + halfH, p1[2] - pz];
  const bRT = [p1[0] + px, p1[1] + halfH, p1[2] + pz];
  const bLB = [p1[0] - px, p1[1] - halfH, p1[2] - pz];
  const bRB = [p1[0] + px, p1[1] - halfH, p1[2] + pz];
  b.face(aRT, bRT, bLT, aLT, col);
  b.face(aLB, bLB, bRB, aRB, col);
  b.face(aRB, bRB, bRT, aRT, col);
  b.face(aLT, bLT, bLB, aLB, col);
}

// Deterministic planner for visible terraced stone walkways, landings, stairs,
// masonry retaining edges, iron handrails and selective grounded planter pockets
// connecting real building doorways to the service-street sidewalk or C1 promenade.
export function planTownDoorstepAccess(id, plan, branchFurniture = [], streetLife = [], { roadX, surface }) {
  if (!isTownChunk(id)) return [];
  const { buildings, lamps, streetTrees, sidewalk } = plan;
  const links = [];
  const acceptedSegs = [];

  const pointHitsBuilding = (other, x, z, pad) => {
    const dx = x - other.x, dz = z - other.z;
    const lx = dx * other.co - dz * other.si;
    const lz = dx * other.si + dz * other.co;
    return Math.abs(lx) < other.w * 0.5 + pad && Math.abs(lz) < other.d * 0.5 + pad;
  };

  const pointHitsLink = (seg, x, z, pad) => {
    const dx = x - seg.sx, dz = z - seg.sz;
    const along = dx * seg.ux + dz * seg.uz;
    const lat = dx * seg.px + dz * seg.pz;
    return along >= -pad && along <= seg.length + pad && Math.abs(lat) < seg.width * 0.5 + pad;
  };

  const tryEvaluateLink = (s, anchor, targetType, targetShift, width) => {
    const doorZ = anchor.doorZ; // exact actual doorway centre, never move the door to fit
    if (Math.abs(doorZ) > s.d * 0.5 - 0.95) return null;
    const [fx, fz] = s.toWorld(anchor.faceX, doorZ);
    const startLx = anchor.faceX + anchor.dir * (anchor.stepDepth - 0.06);
    const [sx, sz] = s.toWorld(startLx, doorZ);
    const nx = anchor.dir * s.co;
    const nz = -anchor.dir * s.si;

    let tx = NaN, tz = NaN, endY = NaN, targetBranchDist = null;
    if (targetType === 'branch') {
      if (id !== TOWN_BRANCH_CHUNK_ID) return null;
      const proj = projectOntoBranch(sx, sz, { searchRadius: 24, maxDistance: 12.0 });
      if (!proj.ok) return null;
      if (proj.z < BRANCH_Z_END + 2.0 || proj.z > BRANCH_Z_START - 2.0) return null;
      // Only link to the matching side of the service street that the door faces.
      const sideSign = proj.signedSide >= 0 ? 1 : -1;
      const dotFace = nx * (-sideSign * proj.normalX) + nz * (-sideSign * proj.normalZ);
      if (dotFace < 0.45) return null;
      const bs = sampleBranchAtZ(proj.z + targetShift);
      if (!bs) return null;
      tx = bs.x + sideSign * BRANCH_SIDEWALK_OUTER * bs.normalX;
      tz = bs.z + sideSign * BRANCH_SIDEWALK_OUTER * bs.normalZ;
      const tOff = tx - roadX(tz);
      if (tOff < TOWN_DOORSTEP_LIMITS.minC1Offset + 0.12) return null;
      // Must leave enough room outside the branch sidewalk edge.
      if (proj.distance <= BRANCH_SIDEWALK_OUTER + 0.35) return null;
      const surfT = surface(tx, tz);
      if (!Number.isFinite(surfT)) return null;
      endY = Math.max(bs.y + 0.04, surfT + 0.075);
      targetBranchDist = BRANCH_SIDEWALK_OUTER;
    } else {
      if (anchor.side !== 'front') return null;
      if (nx > -0.65) return null;
      const sw = sampleSidewalkOuterAtZ(sidewalk, sz + targetShift);
      if (!sw) return null;
      const sOff = sx - roadX(sz);
      const gap = sOff - sw.hi;
      if (gap < 0.40 || gap > 8.5) return null;
      tz = sz + targetShift;
      tx = roadX(tz) + sw.hi - 0.04;
      const surfT = surface(tx, tz);
      if (!Number.isFinite(surfT)) return null;
      endY = surfT + 0.12;
    }

    const dx = tx - sx, dz = tz - sz;
    const length = Math.hypot(dx, dz);
    if (length < 0.38 || length > 9.5) return null;
    const ux = dx / length, uz = dz / length;
    const alignDot = ux * nx + uz * nz;
    if (alignDot < 0.62) return null;
    const px = -uz, pz = ux;

    // A low stone threshold (up to 8cm above the existing door step) can
    // level an otherwise safe landing on the cross-slope without burying it.
    let doorstepGround=-Infinity;
    const initialLen=Math.min(.65,length*.45);
    for(let i=0;i<=5;i++)for(const lat of [-width*.5,0,width*.5]){const a=initialLen*i/5;doorstepGround=Math.max(doorstepGround,surface(sx+ux*a+px*lat,sz+uz*a+pz*lat));}
    const startY=Math.max(anchor.stepTopY,doorstepGround+.015);
    const thresholdRise=startY-anchor.stepTopY;
    if(!Number.isFinite(startY)||thresholdRise>.08)return null;
    const elevDiff = startY - endY;
    if (Math.abs(elevDiff) > TOWN_DOORSTEP_LIMITS.maxSlopeDrop) return null;

    // Sample terrain, road clearances, building clearances & prop clearances across footprint.
    const stepsLong = Math.max(3, Math.ceil(length / 0.65));
    const halfW = width * 0.5;
    let minGroundY = Infinity;
    let maxGroundY = -Infinity;
    let minC1Offset = Infinity;
    let minBranchDist = id === TOWN_BRANCH_CHUNK_ID ? Infinity : null;

    for (let i = 0; i <= stepsLong; i++) {
      const t = i / stepsLong;
      const along = t * length;
      const isTargetEnd = i === stepsLong;
      const isOwnerStart = along < 0.35;
      for (const lat of [-halfW, 0, halfW]) {
        const wx = sx + ux * along + px * lat;
        const wz = sz + uz * along + pz * lat;
        const gy = surface(wx, wz);
        if (!Number.isFinite(gy)) return null;
        minGroundY = Math.min(minGroundY, gy);
        maxGroundY = Math.max(maxGroundY, gy);

        const off = wx - roadX(wz);
        minC1Offset = Math.min(minC1Offset, off);
        // Strictly clear of C1 asphalt/shoulder.
        if (off < (isTargetEnd && targetType === 'c1' ? TOWN_DOORSTEP_LIMITS.minC1Offset : TOWN_DOORSTEP_LIMITS.minC1Offset + 0.08)) {
          return null;
        }
        if (overlapsLegacyReserve(id, off - 0.12, off + 0.12, wz - 0.12, wz + 0.12)) return null;

        if (id === TOWN_BRANCH_CHUNK_ID) {
          const bp = projectOntoBranch(wx, wz, { searchRadius: 16, maxDistance: 14 });
          if (bp.ok) {
            minBranchDist = Math.min(minBranchDist, bp.distance);
            const minAllowed = isTargetEnd && targetType === 'branch'
              ? BRANCH_SIDEWALK_OUTER - 0.18
              : BRANCH_SIDEWALK_OUTER - 0.04;
            if (bp.distance < minAllowed) return null;
          }
        }

        for (const other of buildings) {
          if (other === s) continue;
          if (pointHitsBuilding(other, wx, wz, TOWN_DOORSTEP_LIMITS.minBuildingPad)) return null;
        }
        if (!isOwnerStart) {
          if (pointHitsBuilding(s, wx, wz, 0.02)) return null;
        }
        for (const seg of acceptedSegs) {
          if (pointHitsLink(seg, wx, wz, 0.25)) return null;
        }
      }

      // Check prop clearances along centerline.
      const cx = sx + ux * along;
      const cz = sz + uz * along;
      if (lamps.some(l => Math.hypot(cx - l.x, cz - l.z) < halfW + TOWN_DOORSTEP_LIMITS.minLampPad)) return null;
      if (streetTrees.some(tr => Math.hypot(cx - tr.x, cz - tr.z) < halfW + TOWN_DOORSTEP_LIMITS.minTreePad)) return null;
      if (branchFurniture.some(f => Math.hypot(cx - f.x, cz - f.z) < halfW + f.radius + TOWN_DOORSTEP_LIMITS.minPropPad)) return null;
      if (streetLife.some(it => Math.hypot(cx - it.x, cz - it.z) < halfW + it.radius + TOWN_DOORSTEP_LIMITS.minPropPad)) return null;
    }

    // Determine landing & stair run with realistic riser height / tread depth.
    const absElev = Math.abs(elevDiff);
    let landingLen = length >= 2.2 ? clamp(length * 0.24, 0.65, 1.15) : Math.min(length * 0.45, 0.65);
    let stairRun = Math.max(0, length - landingLen);
    let stepCount = 0;
    let riserHeight = 0;
    let treadDepth = 0;

    if (absElev > 0.16 && stairRun >= 0.34) {
      stepCount = Math.max(1, Math.min(14, Math.ceil(absElev / 0.19)));
      riserHeight = absElev / stepCount;
      if (riserHeight > TOWN_DOORSTEP_LIMITS.maxRiser) return null;
      treadDepth = stairRun / stepCount;
      if (treadDepth < TOWN_DOORSTEP_LIMITS.minTread) {
        // Reclaim some landing depth for comfortable treads.
        const needed = stepCount * TOWN_DOORSTEP_LIMITS.minTread;
        if (needed <= length - 0.32) {
          stairRun = needed;
          landingLen = length - stairRun;
          treadDepth = stairRun / stepCount;
        } else {
          // Reduce step count only if riser stays within limit.
          const fitSteps = Math.max(1, Math.floor(stairRun / TOWN_DOORSTEP_LIMITS.minTread));
          const fitRiser = absElev / fitSteps;
          if (fitRiser > TOWN_DOORSTEP_LIMITS.maxRiser) return null;
          stepCount = fitSteps;
          riserHeight = fitRiser;
          treadDepth = stairRun / stepCount;
        }
      }
    } else if (absElev > 0.26) {
      return null;
    }

    // The terrace mesh can rise above the analytic landing or a tread near a
    // retaining edge. Prove the actual rendered surface remains below the
    // walkable top, using dense cross-sections before accepting any link.
    const walkSamples=Math.max(4,Math.ceil(length/.08));
    for(let j=0;j<=walkSamples;j++){
      const along=Math.min(length-1e-6,length*j/walkSamples);
      let top=startY;
      if(along>=landingLen){
        if(stepCount>0){const i=Math.min(stepCount,Math.floor((along-landingLen)/(stairRun/stepCount))+1);top=startY+(endY-startY)*i/stepCount;}
        else top=(startY+endY)*.5;
      }
      for(const lat of [-halfW,-halfW*.5,0,halfW*.5,halfW]){
        const xx=sx+ux*along+px*lat,zz=sz+uz*along+pz*lat;
        if(surface(xx,zz)>top+.01)return null;
      }
    }

    const foundationY = minGroundY - 0.28;
    const minBurial = minGroundY - foundationY;
    const hasHandrail = stepCount >= TOWN_DOORSTEP_LIMITS.minStepsForHandrail || absElev >= 0.52;
    const doubleHandrail = stepCount >= 5;

    // Optional single grounded planter pocket beside longer landings (never floating/overlapping).
    let hasPlanterPocket = false;
    let planterPos = null;
    if (length >= 3.2 && landingLen >= 0.65) {
      for (const sideSgn of [1, -1]) {
        const plLat = sideSgn * (halfW + 0.56);
        const plAlong = landingLen * 0.55;
        const plx = sx + ux * plAlong + px * plLat;
        const plz = sz + uz * plAlong + pz * plLat;
        const plOff = plx - roadX(plz);
        if (plOff < TOWN_DOORSTEP_LIMITS.minC1Offset + 0.65) continue;
        if (overlapsLegacyReserve(id, plOff - 0.55, plOff + 0.55, plz - 0.55, plz + 0.55)) continue;
        if (id === TOWN_BRANCH_CHUNK_ID) {
          const bp = projectOntoBranch(plx, plz, { searchRadius: 12, maxDistance: 10 });
          if (bp.ok && bp.distance < BRANCH_SIDEWALK_OUTER + 0.60) continue;
        }
        if (buildings.some(other => pointHitsBuilding(other, plx, plz, 0.42))) continue;
        if (lamps.some(l => Math.hypot(plx - l.x, plz - l.z) < 0.95)) continue;
        if (streetTrees.some(tr => Math.hypot(plx - tr.x, plz - tr.z) < 1.25)) continue;
        if (branchFurniture.some(f => Math.hypot(plx - f.x, plz - f.z) < f.radius + 0.62)) continue;
        if (streetLife.some(it => Math.hypot(plx - it.x, plz - it.z) < it.radius + 0.62)) continue;
        if (acceptedSegs.some(seg => pointHitsLink(seg, plx, plz, 0.52))) continue;
        const ply = surface(plx, plz);
        if (!Number.isFinite(ply)) continue;
        hasPlanterPocket = true;
        planterPos = [plx, ply, plz];
        break;
      }
    }

    return {
      id,
      buildingSeed: s.seed,
      buildingRow: s.row,
      side: anchor.side,
      targetType,
      doorPoint: [fx, fz],
      stepPoint: [sx, sz],
      targetPoint: [tx, tz],
      startY, thresholdRise,
      endY,
      elevationDelta: endY - startY,
      width,
      length,
      landingLen,
      stairRun,
      stepCount,
      riserHeight,
      treadDepth,
      hasHandrail,
      doubleHandrail,
      hasPlanterPocket,
      planterPos,
      minGroundY,
      maxGroundY,
      foundationY,
      minBurial,
      minC1Offset,
      minBranchDist,
      targetBranchDist,
      angle: Math.atan2(-uz, ux),
      ux, uz, px, pz,
      sx, sz,
      latShift: 0, targetShift
    };
  };

  for (const s of buildings) {
    if (links.length >= TOWN_DOORSTEP_LIMITS.maxLinksPerChunk) break;
    const candidateSides = s.id === TOWN_BRANCH_CHUNK_ID && s.row === 0
      ? ['front', 'rear']
      : ['front'];

    for (const side of candidateSides) {
      if (links.length >= TOWN_DOORSTEP_LIMITS.maxLinksPerChunk) break;
      const anchor = getBuildingDoorAnchor(s, side);
      if (!anchor) continue;
      // On chunk -20, prefer the service-street sidewalk first when the door faces it.
      const targets = id === TOWN_BRANCH_CHUNK_ID ? ['branch', 'c1'] : ['c1'];
      let chosen = null;
      for (const targetType of targets) {
        // Keep each door fixed; vary only sidewalk landing within a small scan.
        for (const width of [targetType === 'branch' ? 1.44 : 1.48, 1.36, 1.25]) {
          for(const shift of [0,.55,-.55,1.05,-1.05]){
            const cand=tryEvaluateLink(s,anchor,targetType,shift,width);
            if(cand){chosen=cand;break;}
          }
          if(chosen)break;
        }
        if (chosen) break;
      }
      if (chosen) {
        links.push(chosen);
        acceptedSegs.push(chosen);
      }
    }
  }

  return links;
}

// Emit terraced stone walkways, landings, stair runs, buried masonry retaining
// cheeks, wrought-iron handrails and selective grounded planter pockets into tile.prop.
function addDoorstepAccess(b, links, { box, tint, mult }) {
  if (!links.length) return;
  const pave = tint(0xc1b8a6);
  const treadCol = tint(0xb7ae9c);
  const cheekStone = tint(0x9e9585);
  const iron = tint(0x3a403e);
  const terra = tint(0xad6a4b);
  const soil = tint(0x4b3f33);
  const leafA = tint(0x486b42);
  const leafB = tint(0x5b7f4d);
  const petal = tint(0xcf6a60);

  for (const lk of links) {
    const { sx, sz, ux, uz, px, pz, angle, width, length, landingLen, stairRun, stepCount, startY, endY, foundationY } = lk;
    const halfW = width * 0.5;
    const at = (along, lat) => [sx + ux * along + px * lat, sz + uz * along + pz * lat];

    // 1. Stone threshold landing attached cleanly to the door step, buried into terrain.
    const landH = Math.max(0.24, startY - foundationY);
    const [lx, lz] = at(landingLen * 0.5, 0);
    box(b, lx, foundationY + landH * 0.5, lz, landingLen + 0.08, landH, width, pave, angle, true);

    // 2. Stepped stone stair run or gentle paved apron to the sidewalk curb edge.
    if (stepCount > 0 && stairRun > 0.01) {
      const td = stairRun / stepCount;
      const dy = (endY - startY) / stepCount;
      for (let i = 0; i < stepCount; i++) {
        const s0 = landingLen + i * td;
        const stepTop = startY + (i + 1) * dy;
        const stepH = Math.max(0.22, stepTop - foundationY);
        const [wx, wz] = at(s0 + td * 0.5, 0);
        const col = i % 2 === 0 ? treadCol : mult(treadCol, 0.95);
        box(b, wx, foundationY + stepH * 0.5, wz, td + 0.04, stepH, width, col, angle, true);
      }
      // Flush nose apron bridging the last riser into the sidewalk edge.
      if (landingLen + stairRun < length - 0.02) {
        const rem = length - (landingLen + stairRun);
        const [ax, az] = at(landingLen + stairRun + rem * 0.5, 0);
        const apH = Math.max(0.20, endY - foundationY);
        box(b, ax, foundationY + apH * 0.5, az, rem + 0.04, apH, width, pave, angle, true);
      }
    } else {
      const apronLen = Math.max(0.20, length - landingLen);
      const midY = (startY + endY) * 0.5;
      const apH = Math.max(0.22, midY - foundationY);
      const [ax, az] = at(landingLen + apronLen * 0.5, 0);
      box(b, ax, foundationY + apH * 0.5, az, apronLen + 0.06, apH, width, pave, angle, true);
    }

    // 3. Low masonry retaining cheek walls along both edges where above grade.
    const riseAboveGrade = Math.max(startY, endY) - lk.minGroundY;
    const hasCheek = riseAboveGrade > 0.24 && length >= 1.15;
    if (hasCheek) {
      const cheekThick = 0.16;
      const cheekLat = halfW + cheekThick * 0.5 - 0.01;
      for (const sideSgn of [-1, 1]) {
        const lat = sideSgn * cheekLat;
        // Landing cheek block
        const lTop = startY + 0.16;
        const lH = Math.max(0.28, lTop - foundationY);
        const [clx, clz] = at(landingLen * 0.5, lat);
        box(b, clx, foundationY + lH * 0.5, clz, landingLen + 0.06, lH, cheekThick, cheekStone, angle, true);
        // Down-slope stepped cheek segments (2-3 spans, crisp silhouette)
        if (stairRun > 0.35) {
          const segs = stairRun > 2.6 ? 3 : 2;
          const segLen = stairRun / segs;
          for (let j = 0; j < segs; j++) {
            const tMid = (j + 0.5) / segs;
            const cTop = mix(startY, endY, tMid) + 0.16;
            const cH = Math.max(0.26, cTop - foundationY);
            const [cx, cz] = at(landingLen + (j + 0.5) * segLen, lat);
            box(b, cx, foundationY + cH * 0.5, cz, segLen + 0.04, cH, cheekThick, mult(cheekStone, 0.96), angle, true);
          }
        }
      }
    }

    // 4. Slim dark wrought-iron handrail on steep runs (>= 3 risers).
    if (lk.hasHandrail) {
      const railSides = lk.doubleHandrail ? [-1, 1] : [1];
      const railH = 0.88;
      const railBaseOff = hasCheek ? 0.16 : 0.0;
      for (const sideSgn of railSides) {
        const lat = sideSgn * (halfW + 0.06);
        const sTop = Math.max(0.15, landingLen * 0.72);
        const sBot = Math.max(sTop + 0.35, landingLen + stairRun - 0.12);
        const yTop = startY + railBaseOff;
        const yBot = endY + railBaseOff;
        const [tx0, tz0] = at(sTop, lat);
        const [bx0, bz0] = at(sBot, lat);
        // End posts
        box(b, tx0, yTop + railH * 0.5 - 0.08, tz0, 0.048, railH + 0.16, 0.048, iron, angle);
        box(b, bx0, yBot + railH * 0.5 - 0.08, bz0, 0.048, railH + 0.16, 0.048, iron, angle);
        // Mid post on longer stair runs
        if (sBot - sTop > 2.2) {
          const [mx0, mz0] = at((sTop + sBot) * 0.5, lat);
          const yMid = (yTop + yBot) * 0.5;
          box(b, mx0, yMid + railH * 0.5 - 0.08, mz0, 0.044, railH + 0.16, 0.044, iron, angle);
        }
        // Sloped top rail bar with exact outward normals
        addSlopedRailBeam(b, [tx0, yTop + railH, tz0], [bx0, yBot + railH, bz0], 0.028, 0.024, iron);
      }
    }

    // 5. Selective stone-curbed planter pocket beside longer landings.
    if (lk.hasPlanterPocket && lk.planterPos) {
      const [plx, ply, plz] = lk.planterPos;
      const bedBot = ply - 0.24;
      const bedTop = ply + 0.24;
      box(b, plx, (bedBot + bedTop) * 0.5, plz, 0.78, bedTop - bedBot, 0.78, cheekStone, angle, true);
      addPlanterProp(b, plx, bedTop, plz, angle, box, tint, true);
    }
  }
}
