/* Unique nonrepeating 576m coastal town approach on main route C1.
   Exact chunks: -20, -21, -22 (3 x 192m, z in [-4224, -3648]).
   Stage 1 scenic urban through-route; chunk -20 reserves the private Stage 2b
   visual service street corridor from town-route-graph.js (still non-drivable). */
import {
  TOWN_BRANCH_CHUNK_ID,
  sampleBranchAtZ,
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

// Restrained Mediterranean-Atlantic coastal palette.
const WALL_PALETTE = Object.freeze([
  0xded7c8, 0xd4cbb8, 0xcabca4, 0xc6c3b8,
  0xcfbf9c, 0xc7a790, 0xbec5bd, 0xd9d1c0
]);
const ROOF_PALETTE = Object.freeze([0x8e624b, 0x7d5d4b, 0x6a6a63, 0x996b50]);
const SHUTTER_PALETTE = Object.freeze([0x435852, 0x565c52, 0x685647, 0x4b5c61]);
const AWNING_PALETTE = Object.freeze([0x48645d, 0x7d5444, 0x5e6556, 0x6c5848]);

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
      awningColor: pick(AWNING_PALETTE, h2(id, seed, 5104))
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

function addHighBuilding(b, s, { box, tint, mult, h2 }) {
  const wall = tint(s.wallColor);
  const trim = tint(0xdad2c2);
  const stone = tint(0xa79e8e);
  const roof = tint(s.roofColor);
  const roofDark = mult(roof, 0.76);
  const shutter = tint(s.shutterColor);
  const awning = tint(s.awningColor);
  const darkRecess = tint(0x2d3738);
  const glass = tint(0x5d747a);
  const iron = tint(0x434946);
  const wood = tint(0x695543);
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

  // Restrained horizontal string course separating ground shopfront from upper floors.
  bx(0, s.yFloor + s.floorH, 0, s.w + 0.22, 0.20, s.d + 0.22, trim);

  // 3. Road-facing ground-floor recessed shopfront bays (no text/fake logos).
  const faceX = -s.w * 0.5;
  if (s.shop) {
    const bayCount = s.d > 12.8 ? 3 : 2;
    const span = s.d - 1.5;
    const bayW = Math.min(3.1, span / bayCount - 0.72);
    const bayH = 2.48;
    const bayY = s.yFloor + bayH * 0.5;
    for (let i = 0; i < bayCount; i++) {
      const bz = -span * 0.5 + span * (i + 0.5) / bayCount;
      const isLit = h2(s.seed, i, 5301) > 0.35;
      // Outer stone pilaster frame
      bx(faceX - 0.09, bayY, bz - bayW * 0.5 - 0.14, 0.20, bayH + 0.14, 0.24, trim, true);
      bx(faceX - 0.09, bayY, bz + bayW * 0.5 + 0.14, 0.20, bayH + 0.14, 0.24, trim, true);
      bx(faceX - 0.09, s.yFloor + bayH + 0.12, bz, 0.22, 0.22, bayW + 0.54, trim, true);
      // Recessed dark bay plane & glazing (tag 5 subtle warm glow at night)
      bx(faceX - 0.015, bayY - 0.02, bz, 0.04, bayH - 0.08, bayW, darkRecess);
      bx(faceX - 0.04, bayY + 0.14, bz, 0.03, bayH * 0.62, bayW * 0.86, glass, isLit ? 5 : false);
      // Mullion + timber bulkhead kickplate
      bx(faceX - 0.06, s.yFloor + 0.32, bz, 0.07, 0.58, bayW, mult(wood, 0.85));
      bx(faceX - 0.07, bayY + 0.14, bz, 0.045, bayH * 0.62, 0.07, wood);
      // Fabric awning variation on select bays
      if ((i + s.seed) % 2 === 0) {
        const ay0 = s.yFloor + bayH + 0.08;
        const ay1 = ay0 - 0.44;
        const ax0 = faceX - 0.16;
        const ax1 = faceX - 1.02;
        const az0 = bz - bayW * 0.5 - 0.08;
        const az1 = bz + bayW * 0.5 + 0.08;
        b.face(p(ax0, ay0, az0), p(ax1, ay1, az0), p(ax1, ay1, az1), p(ax0, ay0, az1), awning);
        b.face(p(ax1, ay1 - 0.18, az0), p(ax1, ay1 - 0.18, az1), p(ax1, ay1, az1), p(ax1, ay1, az0), mult(awning, 0.84));
      }
    }
  } else {
    // Ground-floor residential door + stone stoop + side windows.
    bx(faceX - 0.06, s.yFloor + 1.12, -s.d * 0.16, 0.10, 2.24, 1.06, wood);
    bx(faceX - 0.28, s.yFloor + 0.10, -s.d * 0.16, 0.54, 0.22, 1.44, stone, true);
    for (const wz of [s.d * 0.18, -s.d * 0.36]) {
      const wy = s.yFloor + 1.60;
      bx(faceX - 0.05, wy, wz, 0.10, 1.24, 1.04, trim);
      bx(faceX - 0.08, wy, wz, 0.04, 1.04, 0.84, glass, false);
      bx(faceX - 0.11, wy - 0.57, wz, 0.22, 0.09, 1.14, trim);
    }
  }

  // 4. Upper-floor restrained windows with shutters & occasional balconies.
  const winCols = s.d > 13.0 ? 4 : 3;
  const winSpan = s.d - 2.2;
  for (let f = 1; f < s.floors; f++) {
    const wy = s.yFloor + s.floorH + (f - 1) * s.upperH + 1.42;
    const isBalconyFloor = s.balcony && f === 1;
    for (let i = 0; i < winCols; i++) {
      const wz = -winSpan * 0.5 + winSpan * i / Math.max(1, winCols - 1);
      const ww = 0.92, wh = isBalconyFloor && i === 1 ? 1.85 : 1.18;
      const wcy = isBalconyFloor && i === 1 ? wy - 0.30 : wy;
      const isLit = h2(s.seed, f * 17 + i, 5311) > 0.56;
      // Stone surround + recessed glass
      bx(faceX - 0.05, wcy, wz, 0.10, wh + 0.18, ww + 0.18, trim);
      bx(faceX - 0.08, wcy, wz, 0.04, wh, ww, darkRecess);
      bx(faceX - 0.10, wcy, wz, 0.025, wh * 0.84, ww * 0.82, glass, isLit ? 5 : false);
      // Crossbar muntins + sill
      bx(faceX - 0.115, wcy, wz, 0.03, wh, 0.055, trim);
      bx(faceX - 0.115, wcy + 0.08, wz, 0.03, 0.045, ww, trim);
      bx(faceX - 0.14, wcy - wh * 0.54, wz, 0.22, 0.09, ww + 0.26, trim);
      // Shutters on sides
      for (const side of [-1, 1]) {
        bx(faceX - 0.10, wcy, wz + side * (ww * 0.5 + 0.24), 0.055, wh + 0.04, 0.32, shutter);
      }
      // Projecting stone balcony with slim iron balustrade on select 2nd-floor bays
      if (isBalconyFloor && (i === 1 || (winCols === 4 && i === 2))) {
        const bw = 2.05, bd = 0.88, by = wy - 1.24;
        bx(faceX - bd * 0.5, by, wz, bd, 0.18, bw, stone, true);
        bx(faceX - bd + 0.05, by + 0.92, wz, 0.06, 0.06, bw, iron);
        for (const bz of [-bw * 0.45, -bw * 0.22, 0, bw * 0.22, bw * 0.45]) {
          bx(faceX - bd + 0.05, by + 0.48, wz + bz, 0.045, 0.86, 0.045, iron);
        }
        for (const side of [-1, 1]) {
          bx(faceX - bd * 0.5, by + 0.92, wz + side * (bw * 0.5 - 0.04), bd, 0.06, 0.06, iron);
        }
      }
    }
    // Restrained side-return windows so buildings read three-dimensionally at angles.
    for (const sideZ of [-1, 1]) {
      const sz = sideZ * (s.d * 0.5);
      const sx = -s.w * 0.18;
      bx(sx, wy, sz + sideZ * 0.05, 0.96, 1.24, 0.10, trim);
      bx(sx, wy, sz + sideZ * 0.08, 0.78, 1.04, 0.04, glass, false);
    }
  }

  // The new bypass sees the back of the central block. Add a restrained
  // residential rear facade in High only; no geometry extends into the road.
  if(s.id===TOWN_BRANCH_CHUNK_ID&&s.row===0){
    const rear=s.w*.5;
    for(let f=0;f<s.floors;f++){
      const y=s.yFloor+(f===0?1.6:s.floorH+(f-1)*s.upperH+1.42);
      for(const zz of [-s.d*.27,s.d*.27]){
        const lit=h2(s.seed,f+Math.round(zz*4),5344)>.8;
        bx(rear+.04,y,zz,.09,1.25,1.07,trim);
        bx(rear+.09,y,zz,.035,1.06,.87,glass,lit?5:false);
        bx(rear+.12,y,zz,.025,1.03,.045,trim);
        bx(rear+.13,y-.67,zz,.23,.09,1.20,stone,true);
        bx(rear+.09,y,zz-.69,.05,1.09,.29,shutter);
        bx(rear+.09,y,zz+.69,.05,1.09,.29,shutter);
      }
    }
    // Utility door sits on the existing foundation, without a projecting ramp.
    bx(rear+.035,s.yFloor+1.05,0,.09,2.10,.94,wood);
    bx(rear+.085,s.yFloor+1.06,-.31,.035,.06,.07,iron);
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
  for (let z=-3708;z>=-3784;z-=9) {
    for(const side of [-1,1]) {
      if(result.filter(p=>p.kind==='shrub').length>=5) break;
      tryPlace('shrub',z,side,7.35,1.12);
    }
  }
  return result;
}

function addBranchFurniture(tile, furniture, {box,tint,mult}) {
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
    } else {
      // Existing foliage atlas, no new draw/material; low stone planting bed.
      box(b,x,y+.06,z,1.46,.25,1.46,stone,angle,true);
      box(b,x,y+.20,z,1.28,.16,1.28,terracotta,angle);
      tile.plants.push([5,x,y+.27,z,2.03,2.34,angle,0.93]);
    }
  }
}
export function buildCoastalTown(tile, id, mobile, { roadX, roadSlope, surface, h2, box, tint, mult }) {
  if (!isTownChunk(id)) return null;
  const b = tile.prop;
  const firstV = b.p.length / 3;
  const firstI = b.i.length;
  const plan = planTownChunk(id, { surface, roadX, roadSlope, h2 });
  const branchFurniture=mobile?[]:planBranchFurniture(id,plan.buildings,{roadX,surface});

  addSidewalk(b, plan.sidewalk, mobile, { roadX, surface, tint, mult });

  for (const s of plan.buildings) {
    if (mobile) addLowBuilding(b, s, { box, tint, mult });
    else addHighBuilding(b, s, { box, tint, mult, h2 });
  }

  // Minor urban street lamps & stone tree-pit curbs (High only to stay ultra-light on Low).
  if (!mobile) {
    const poleCol = tint(0x3f4644);
    const lanternGlass = tint(0xe8d9b5);
    const curbStone = tint(0xa39b8d);
    for (const lp of plan.lamps) {
      const foot = lp.y - 0.10;
      const top = lp.y + 3.85;
      box(b, lp.x, (foot + top) * 0.5, lp.z, 0.11, top - foot, 0.11, poleCol, lp.angle);
      box(b, lp.x - 0.24, top - 0.08, lp.z, 0.52, 0.10, 0.12, poleCol, lp.angle);
      box(b, lp.x - 0.42, top - 0.20, lp.z, 0.24, 0.16, 0.22, lanternGlass, lp.angle, 5);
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

  if(!mobile) addBranchFurniture(tile,branchFurniture,{box,tint,mult});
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
